-- B43 (27 Dec 2026; 03 §1.8): private.job_complete_deletions, as created in 20261224105000_b43_deletion_job.sql, with two changes.
-- The run completes up to 200 members in ONE transaction, and each deletion writes its audit row last (20261225355800), so from the
-- first completed member on the run holds the audit chain's lock until it commits. A call that holds a row the next member needs and
-- then wants the chain (block_user on a shared trip, the report calls) and the run wait for each other: a deadlock (proved with two
-- sessions, tools/races/b33-races.int.test.ts). A wait for a lock in a member's block now lasts at most 300 ms (less than
-- deadlock_timeout), so the job is never the deadlock victim (the other call rarely is: only when its wait began 0.7 s or more before the job's),
-- the member is skipped for this run (SQLSTATE 55P03 is not counted as a failure) and comes back in ten
-- minutes; a member that stays blocked shows as overdue as before. The clean-up of the expired codes runs before the members, while
-- no audit row has been written (it waits on a code a staff call holds, and that call audits).
-- replaces: private.job_complete_deletions 20261224105000
create or replace function private.job_complete_deletions(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_uid uuid;
  v_done integer := 0;
  v_failed integer := 0;
  v_state text;
  v_overdue integer;
  v_codes_failed text;
  v_error text;
  v_lock text := pg_catalog.current_setting('lock_timeout');
begin
  insert into private.job_runs (job, started_at) values ('complete-deletions', pg_catalog.clock_timestamp())
  returning id into v_run;
  -- First, before any deletion has written its audit row: the code clean-up waits on a code that a staff call holds, and a staff call
  -- that holds a code and then audits would deadlock with a job that already holds the audit chain.
  begin
    delete from private.banned_subjects as b where b.kind = 'kept' and b.until is not null and b.until <= p_now and b.report_ids = '{}';
    update private.banned_subjects as b set until = null where b.kind = 'kept' and b.until is not null and b.until <= p_now and b.report_ids <> '{}';
  exception when others then
    get stacked diagnostics v_codes_failed = returned_sqlstate;
  end;
  for v_uid in
    select pp.user_id from public.profile_private as pp
    where pp.deletion_requested_at is not null and private.deletion_earliest_at(pp.deletion_requested_at) <= p_now
      and private.deletion_ready(pp.user_id, p_now)
    order by pp.deletion_requested_at, pp.user_id limit 200
  loop
    begin
      -- From the first completed member on, this transaction holds the audit chain's lock (03 §1.8: the chain is the last lock, and a
      -- member's audit row is written at its end) until the whole run commits, and from the code clean-up on it holds the codes it
      -- touched. A call that holds a row this member needs and then wants the chain or a code (block_user, the report calls) would
      -- wait for us while we wait for it: a deadlock. So every wait for a lock is short, shorter than deadlock_timeout: the job is
      -- never the victim, the member is skipped and comes back in ten minutes.
      perform pg_catalog.set_config('lock_timeout', '300ms', true);
      if private.deletion_ready(v_uid, p_now) then
        perform svc.delete_account(v_uid, p_now);
        v_done := v_done + 1;
      end if;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      -- PT404 with no profile left: gone since the list was read. With the profile still there, a helper refused: a failure.
      -- 55P03: the short wait above ran out, a retry later, not a failure (a member that stays blocked shows as overdue).
      if v_state = '55P03' then
        null;
      elsif v_state is distinct from 'PT404' or exists (select 1 from public.profile_private as pp where pp.user_id = v_uid) then
        v_failed := v_failed + 1;
        v_error := v_state;
      end if;
    end;
  end loop;
  perform pg_catalog.set_config('lock_timeout', v_lock, true);
  v_error := case when v_failed > 0 then 'deletions_failed: ' || v_failed || ' (' || v_error || ')' end;
  select count(*) into v_overdue from public.profile_private as pp
  where pp.deletion_requested_at is not null and private.deletion_due_at(pp.deletion_requested_at) + interval '1 day' <= p_now;
  if v_overdue > 0 then
    v_error := concat_ws('; ', v_error, 'deletions_overdue: ' || v_overdue);
  end if;
  if v_codes_failed is not null then
    v_error := concat_ws('; ', v_error, 'codes_failed: ' || v_codes_failed);
  end if;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_done, error = v_error where r.id = v_run;
  return v_done;
end;
$$;
revoke all on function private.job_complete_deletions(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_complete_deletions(timestamptz) is
  'B43 part 6, 03 §3.18 and §6: the job (every ten minutes) that completes the ready account deletions with svc.delete_account, each in its own block, waiting at most 300 ms for a lock in each member''s block (the run holds the audit chain once a member is done); one job_runs row (counts and SQLSTATEs only).';

-- The rule for the next author of a function that writes an audit row (03 §1.8, the audit chain is the last lock): the chain's one lock is
-- taken here and held to the end of the transaction, so every row lock the call needs, and every private.emit to a member (it takes a key
-- share on the recipient's row), comes BEFORE the first audit row; and a job that runs several audited calls in one transaction holds
-- the chain from the second call on, so it waits for a lock only briefly (lock_timeout) or commits between calls.
-- replaces: private.audit 20261112090000
comment on function private.audit(uuid, text, text, text, jsonb, text) is
  '03 §1.7 and §1.8: writes one audit row under the chain''s one transaction lock, held to the end of the transaction. Take every row lock and send every private.emit BEFORE the first audit row (a call that audits and then waits for a row, or tells a member, deadlocks with a call that holds that row and wants the chain). A job that runs several audited calls in one transaction holds the chain from the second call on: it waits briefly (lock_timeout) or commits between calls (private.job_complete_deletions).';
