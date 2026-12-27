-- B43 (08 §20.4; the decisions log of 24 Dec): the audit purge keeps a member's `account.deleted` row while that
-- member still has consent records. private.job_retention_consents dates them by it, so a purge that took the row
-- after that step had failed would have kept them for good. Forward-only.

-- replaces: private.purge_audit_log 20261225353200
-- Removes audit rows older than 12 months (by UTC, so no session time zone moves the line) and writes the checkpoint.
-- A chain that does not verify is left untouched: removing rows would destroy the evidence.
create or replace function private.purge_audit_log(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cutoff constant timestamptz := ((p_now at time zone 'UTC') - interval '12 months') at time zone 'UTC';
  v_head bigint;
  v_head_hash bytea;
  v_doomed bigint[];
  v_checkpoint bigint;
  v_rows integer;
begin
  -- Two runs never work from the same picture of the chain. Writers of the log do not take this lock.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.audit_checkpoints'));
  -- Writers commit in id order (the chain's own lock), so nothing below this head is still uncommitted.
  select a.id, a.row_hash into v_head, v_head_hash from private.audit_log as a order by a.id desc limit 1;
  if v_head is null and not exists (select 1 from private.audit_checkpoints) then
    return 0;
  end if;
  if exists (select 1 from private.verify_audit_chain()) then
    raise exception using errcode = 'PT409', message = 'invalid_state', hint = 'errors.invalid_state',
      detail = pg_catalog.json_build_object('table', 'private.audit_log', 'chain', 'broken')::text;
  end if;
  select coalesce(pg_catalog.array_agg(a.id), '{}') into v_doomed
  from private.audit_log as a
  where a.at < v_cutoff and a.id < v_head and a.action not like 'wallet.%'
    -- private.job_retention_consents dates a member's consent records by this row: it stays while any is left.
    and not (a.action = 'account.deleted' and a.entity = 'user'
      and exists (select 1 from public.consents as c where c.user_id::text = a.entity_id));

  v_rows := pg_catalog.cardinality(v_doomed);

  insert into private.audit_checkpoints (at, head_id, head_hash, purged)
  values (p_now, v_head, v_head_hash, v_rows)
  returning id into v_checkpoint;
  -- Before the removal: the kept rows that lose their predecessor, and the kept row each one will then follow.
  insert into private.audit_bridges (checkpoint_id, row_id, row_hash, after_id, after_hash)
  select v_checkpoint, c.id, c.row_hash, k.id, k.row_hash
  from (select a.id, a.row_hash, pg_catalog.lag(a.id) over (order by a.id) as previous_id
    from private.audit_log as a where a.id <= v_head) as c
  left join lateral (select x.id, x.row_hash from private.audit_log as x
    where x.id < c.id and x.id <> all (v_doomed) order by x.id desc limit 1) as k on true
  where c.id <> all (v_doomed) and c.previous_id = any (v_doomed);

  if v_rows > 0 then
    perform pg_catalog.set_config('cousj.retention_job', 'on', true);
    delete from private.audit_log as a where a.id = any (v_doomed);
    perform pg_catalog.set_config('cousj.retention_job', '', true);
  end if;
  return v_rows;
end;
$$;
revoke all on function private.purge_audit_log(timestamptz) from public, anon, authenticated, service_role;
