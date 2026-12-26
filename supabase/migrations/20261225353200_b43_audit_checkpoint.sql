-- B43 (02 §6.13.5, §10.1; 08 §13.4, §20.7): the audit log's 12-month removal, with the checkpoint hash that closes the
-- gap B03c left open (a hash chain alone cannot show rows missing from its end). Money actions ('wallet.*') and the
-- newest row always stay. Forward-only.

-- One row per run: the chain's head at that moment. The newest one is the anchor of the chain's end.
create table private.audit_checkpoints (
  id bigint generated always as identity primary key,
  at timestamptz not null,
  head_id bigint not null,
  head_hash bytea not null,
  purged integer not null check (purged >= 0)
);
-- One row per gap the removal left: this row may follow that one (after_id null: it is now the first).
create table private.audit_bridges (
  id bigint generated always as identity primary key,
  checkpoint_id bigint not null references private.audit_checkpoints (id),
  row_id bigint not null,
  row_hash bytea not null,
  after_id bigint,
  after_hash bytea, -- that row's own hash: nothing else in the chain commits to it once the gap is made
  check ((after_id is null) = (after_hash is null))
);
create index audit_bridges_row on private.audit_bridges (row_id);
create index audit_bridges_checkpoint on private.audit_bridges (checkpoint_id);

alter table private.audit_checkpoints enable row level security; -- no policy, no client
alter table private.audit_bridges enable row level security; -- no policy, no client
revoke all on private.audit_checkpoints, private.audit_bridges from public, anon, authenticated, service_role;

create trigger audit_checkpoints_append_only before update or delete on private.audit_checkpoints
  for each row execute function private.forbid_update_delete();
create trigger audit_checkpoints_no_truncate before truncate on private.audit_checkpoints
  for each statement execute function private.forbid_update_delete();
create trigger audit_bridges_append_only before update or delete on private.audit_bridges
  for each row execute function private.forbid_update_delete();
create trigger audit_bridges_no_truncate before truncate on private.audit_bridges
  for each statement execute function private.forbid_update_delete();

-- 08 §13.4 T-AUD-02. replaces 20261018050000's text: a gap is now allowed only where the removal recorded one, the
-- first row must be the chain's start or a recorded one, and the newest checkpoint's head must still be there ('tail',
-- with that head's id).
-- replaces: private.verify_audit_chain 20261018050000
create or replace function private.verify_audit_chain() returns table (id bigint, problem text)
language sql stable set search_path = ''
as $$
  with chain as (
    select
      a.id,
      a.prev_hash,
      a.row_hash,
      sha256(a.prev_hash || convert_to(private.audit_canonical(a), 'UTF8')) as expected,
      lag(a.row_hash) over (order by a.id) as previous,
      lag(a.id) over (order by a.id) as previous_id
    from private.audit_log as a
  )
  select c.id, case when c.row_hash <> c.expected then 'row_hash' else 'prev_hash' end
  from chain as c
  where c.row_hash <> c.expected
    or (c.prev_hash <> coalesce(c.previous, decode(repeat('00', 32), 'hex'))
      and not exists (select 1 from private.audit_bridges as b
        where b.row_id = c.id and b.row_hash = c.row_hash and b.after_id is not distinct from c.previous_id
          and b.after_hash is not distinct from c.previous))
  union all
  select k.head_id, 'tail'
  from (select x.head_id, x.head_hash from private.audit_checkpoints as x order by x.id desc limit 1) as k
  where not exists (select 1 from private.audit_log as a where a.id = k.head_id and a.row_hash = k.head_hash)
  order by 1
$$;

-- Removes audit rows older than 12 months (by UTC, so no session time zone moves the line) and writes the checkpoint.
-- A chain that does not verify is left untouched: removing rows would destroy the evidence.
create function private.purge_audit_log(p_now timestamptz default now()) returns integer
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
  where a.at < v_cutoff and a.id < v_head and a.action not like 'wallet.%';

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

-- replaces 20261225342420's text: the job_runs removal, and now the audit log's. Returns the rows deleted.
-- The nightly job gains the audit removal as a step of its own, so a broken chain stops only that step.
-- replaces: private.job_privacy_retention 20261225348300
create or replace function private.job_privacy_retention(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_step integer;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('privacy-retention', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    v_step := private.job_retention_exports(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_exports: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_signin_log(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_signin_log: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_chat(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_chat: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_consents(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_consents: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_requests(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_requests: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_locations(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_locations: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_trip_events(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_trip_events: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_notifications(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_notifications: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_moderation(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_moderation: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_reliability(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_reliability: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_audit(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_audit: ' || sqlstate);
  end;
  begin
    v_step := private.purge_audit_log(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_audit_log: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_reference(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_reference: ' || sqlstate);
  end;
  begin
    v_step := private.job_pseudonymise_history(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_history: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_standing_seats(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_standing_seats: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_vehicles(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_vehicles: ' || sqlstate);
  end;
  begin
    v_step := private.job_purge_counters(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'purge_counters: ' || sqlstate);
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_privacy_retention(timestamptz) from public, anon, authenticated, service_role;
