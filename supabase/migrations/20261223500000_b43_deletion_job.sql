-- B43 part 6 (design 03 §3.18 as decided 23 Dec 2026, §6): the hourly job that completes the account deletions that are ready.
-- private.job_complete_deletions(p_now) takes the members who asked to delete (deletion_requested_at), oldest request first, at most
-- 200 a run, and completes each one past its seventh day (private.deletion_earliest_at) that private.deletion_ready says can go (nothing running, no seat in a contest, no mark open, and
-- before the tenth day no open dispute) with svc.delete_account, which also removes the sign-in account in the same transaction.
-- Each member is completed in its own block, so one failure never stops the others or rolls back a member already done. A member
-- who is already gone (a second run, a retry) is not a failure. One private.job_runs row per run: the count completed, and an
-- error naming only counts and SQLSTATEs (never an id or a message): `deletions_failed: <n> (<last sqlstate>)` and
-- `deletions_overdue: <n>` for members still there a day after the tenth day (a trip that will not end, a contest nobody decides),
-- so someone looks. It also removes the one-way codes a deletion kept for a suspension (parts 5b, 5c) once their end has passed and no
-- report is still open for them (a code that still waits for a report loses only its date and goes when the report closes); a failure
-- there is `codes_failed: <sqlstate>`. 03 §6 lists the job.

-- The earliest moment a requested deletion may complete: the request plus seven days (168 hours), one named value (decided by the PC
-- manager on the student's delegation, 24 Dec 2026). The latest stays private.deletion_due_at (ten days). Until then the member is
-- signed out and nothing new can start, as since the request; the delay is deliberate. The one value to change if the wait changes.
create function private.deletion_earliest_at(p_requested timestamptz) returns timestamptz
language sql immutable set search_path = ''
as $$ select p_requested + pg_catalog.make_interval(hours => 168) $$;
revoke all on function private.deletion_earliest_at(timestamptz) from public, anon, authenticated, service_role;

create function private.job_complete_deletions(p_now timestamptz default now()) returns integer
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
begin
  insert into private.job_runs (job, started_at) values ('complete-deletions', pg_catalog.clock_timestamp())
  returning id into v_run;
  for v_uid in
    select pp.user_id from public.profile_private as pp
    where pp.deletion_requested_at is not null and private.deletion_earliest_at(pp.deletion_requested_at) <= p_now
    order by pp.deletion_requested_at, pp.user_id limit 200
  loop
    begin
      if private.deletion_ready(v_uid, p_now) then
        perform svc.delete_account(v_uid, p_now);
        v_done := v_done + 1;
      end if;
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      if v_state is distinct from 'PT404' then -- gone since the list was read
        v_failed := v_failed + 1;
        v_error := v_state;
      end if;
    end;
  end loop;
  begin
    delete from private.banned_subjects as b where b.kind = 'kept' and b.until is not null and b.until <= p_now and b.report_ids = '{}';
    update private.banned_subjects as b set until = null where b.kind = 'kept' and b.until is not null and b.until <= p_now and b.report_ids <> '{}';
  exception when others then
    get stacked diagnostics v_codes_failed = returned_sqlstate;
  end;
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
  'B43 part 6, 03 §3.18 and §6: the hourly job that completes the ready account deletions with svc.delete_account, each in its own block; one job_runs row (counts and SQLSTATEs only).';

select cron.schedule('complete-deletions', '40 * * * *', 'select private.job_complete_deletions(now())');
