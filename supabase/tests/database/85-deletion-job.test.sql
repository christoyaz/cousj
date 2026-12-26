-- B43 part 6 (design 03 §3.18 and §6): the job (every ten minutes) that completes the account deletions that are ready,
-- private.job_complete_deletions(p_now). A member is ready when private.deletion_ready says so (nothing running, nothing in
-- dispute before the tenth day); each member is completed in its own block (svc.delete_account), so one that fails never stops
-- the others; one job_runs row per run, naming only counts and SQLSTATEs; a member still there more than a day after the tenth
-- day is named in the row as overdue (a count). Fictitious people only; everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.result_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.last_run() returns text language sql as $$
  select r.rows::text || '|' || coalesce(r.error, '-') || '|' || (r.finished_at is not null)::text
  from private.job_runs as r where r.job = 'complete-deletions' order by r.id desc limit 1
$$;
create function pg_temp.refusal(p_sql text) returns text language plpgsql as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    execute p_sql;
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  end;
  return v_state || ':' || v_message || ':' || case when v_detail like '{%' then coalesce(((v_detail::jsonb) ->> 'reason'), '') else '' end;
end;
$$;
create function pg_temp.alive(p_code text) returns bigint language sql as $$
  select count(*) from public.profiles as p where p.id = pg_temp.uid(p_code)
$$;

-- 1. Who may run it, and when it runs
select is(has_function_privilege('authenticated', 'private.job_complete_deletions(timestamptz)', 'execute'), false, 'a signed-in member cannot run the job');
select is(has_function_privilege('service_role', 'private.job_complete_deletions(timestamptz)', 'execute'), false, 'nor the service: only the schedule does');
select is((select count(*) from cron.job as j where j.jobname = 'complete-deletions' and j.schedule = '*/10 * * * *'
    and j.command = 'select private.job_complete_deletions(now())'), 1::bigint, 'it runs every ten minutes, so a deletion is never more than ten minutes past its tenth day');

-- The fixture driver has a report still open about them: completing them keeps a one-way code of their identity (parts 5b, 5c),
-- which needs the ban list's key.
select vault.create_secret('fictitious-test-key-b43-job', 'ban_hash_key', 'B43 pgTAP only; rolled back');

-- 2. U-INV (a pin only) and U-DRV (open dispute, a trip in progress) ask; U-ACC does not.
insert into auth.sessions (id, user_id) select p.session_id, p.user_id from tests.personas as p where p.code in ('U-INV', 'U-DRV') on conflict do nothing;
select pg_temp.flip($q$ update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select pg_temp.result_as('U-INV', 'select public.request_account_deletion()');
select pg_temp.result_as('U-DRV', 'select public.request_account_deletion()');
-- The fixtures' own member who asked 11 days ago and has nothing left (b4300000-...-de) is ready too.
-- The floor holds for any caller, not only the job: the function itself refuses before the seventh day.
select is(pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''6 days 23 hours'')', pg_temp.uid('U-INV'))),
  'PT409:invalid_state:too_early', 'svc.delete_account refuses an hour before the seventh day, whoever calls it');
select is(pg_temp.alive('U-INV'), 1::bigint, 'and nothing was done');
select is(private.job_complete_deletions(now()), 1, 'the first run completes only the member who asked 11 days ago: the two who asked just now wait');
select is(pg_temp.alive('U-INV') + pg_temp.alive('U-DRV'), 2::bigint, 'nothing completes before the seventh day');
select is(private.job_complete_deletions(now() + interval '6 days 23 hours'), 0, 'not even an hour before the seventh day');
select is(private.job_complete_deletions(now() + interval '7 days'), 1, 'on the seventh day the member with a pin is completed');
select is(pg_temp.last_run(), '1|-|true', 'and the run says so in one row, with no error');
select is(pg_temp.alive('U-INV'), 0::bigint, 'the member with a pin is gone');
select is(pg_temp.alive('U-DRV') + pg_temp.alive('U-ACC'), 2::bigint, 'the driver (a trip in progress) and the member who never asked stay');
select is(private.job_complete_deletions(now() + interval '7 days'), 0, 'a second run finds nothing to do');

-- 3. Days later the trip is over (the jobs ended it) and the tenth day has passed: the driver goes, the dispute stays (never later than
-- the tenth day, the other end of the wait: the seventh-day minimum above, this one the latest).
select pg_temp.flip($q$ update public.trips set status = 'completed', started_at = now(), arrived_at = now(), completed_at = now() where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(private.job_complete_deletions(now() + interval '9 days 23 hours'), 0, 'an hour before the tenth day the driver, with an open dispute, still waits');
select is(private.job_complete_deletions(now() + interval '10 days'), 1, 'on the tenth day, to the second, the driver is completed, whatever is open');
select is(pg_temp.alive('U-DRV'), 0::bigint, 'and gone');

-- 4. One that fails does not stop the others; the run names the failure by state only.
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '8 days'
  where user_id in (select user_id from tests.personas where code in ('U-NEW', 'U-PAST')) $q$);
create function public.fail_for_new() returns trigger language plpgsql as $$
begin
  if old.id = (select p.user_id from tests.personas as p where p.code = 'U-NEW') then
    raise exception using errcode = 'XX999', message = 'planted';
  end if;
  return old;
end;
$$;
create trigger fail_for_new before delete on public.profiles for each row execute function public.fail_for_new();
select is(private.job_complete_deletions(now()), 1, 'with one member failing, the other is still completed');
select is(pg_temp.last_run(), '1|deletions_failed: 1 (XX999)|true', 'the row counts one failure and names its state, never a message or an id');
select is(pg_temp.alive('U-NEW') || ':' || pg_temp.alive('U-PAST'), '1:0', 'U-NEW stays, U-PAST goes');
drop trigger fail_for_new on public.profiles;
-- A PT404 from inside the deletion while the profile is still there is a failure, not "gone since the list was read".
create function public.fail_404_for_new() returns trigger language plpgsql as $$
begin
  if old.id = (select p.user_id from tests.personas as p where p.code = 'U-NEW') then
    raise exception using errcode = 'PT404', message = 'not_found';
  end if;
  return old;
end;
$$;
create trigger fail_404_for_new before delete on public.profiles for each row execute function public.fail_404_for_new();
select is(private.job_complete_deletions(now()), 0, 'a member refused with a not_found from inside the deletion is not completed');
select is(pg_temp.last_run(), '0|deletions_failed: 1 (PT404)|true', 'and counts as a failure while the profile is still there');
drop trigger fail_404_for_new on public.profiles;

-- 5. A member the job cannot complete a day after the tenth day is named as overdue (a count).
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '12 days' where user_id = (select user_id from tests.personas where code = 'U-NEW') $q$);
select pg_temp.flip($q$ update public.trips set driver_id = (select user_id from tests.personas where code = 'U-NEW'),
  status = 'in_progress', completed_at = null, started_at = now(), home_pin = 'SRID=4326;POINT(35.6267 33.9817)' where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(private.job_complete_deletions(now()), 0, 'a member whose trip is still running is not completed');
select is(pg_temp.last_run(), '0|deletions_overdue: 1|true', 'and the run says one is overdue');

-- 4. The codes a deletion kept: removed past their end when no report waits for them; a code that still waits for a report loses only
-- its date; a ban's code and a code still running stay.
insert into private.banned_subjects (subject_hash, action_id, until, report_ids, kind) values
  (pg_catalog.sha256('fixture:code-ended'::bytea), gen_random_uuid(), '2027-03-01 00:00+00', '{}', 'kept'),
  (pg_catalog.sha256('fixture:code-running'::bytea), gen_random_uuid(), '2027-03-20 00:00+00', '{}', 'kept'),
  (pg_catalog.sha256('fixture:code-waiting'::bytea), gen_random_uuid(), '2027-03-01 00:00+00', array['a3900000-0000-4000-8000-000000000001']::uuid[], 'kept'),
  (pg_catalog.sha256('fixture:code-ban'::bytea), gen_random_uuid(), null, '{}', 'ban');
select private.job_complete_deletions('2027-03-10 00:00+00');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = pg_catalog.sha256('fixture:code-ended'::bytea)), 0::bigint,
  'a code whose suspension has ended and that waits for no report is removed');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = pg_catalog.sha256('fixture:code-running'::bytea)), 1::bigint,
  'a code whose suspension is still running stays');
select is((select b.until from private.banned_subjects as b where b.subject_hash = pg_catalog.sha256('fixture:code-waiting'::bytea)), null,
  'a code that waits for an open report stays, with no date any more');
select is((select b.report_ids from private.banned_subjects as b where b.subject_hash = pg_catalog.sha256('fixture:code-waiting'::bytea)),
  array['a3900000-0000-4000-8000-000000000001']::uuid[], 'and still waits for it');
select is((select count(*) from private.banned_subjects as b where b.subject_hash = pg_catalog.sha256('fixture:code-ban'::bytea)), 1::bigint,
  'a ban''s code is never touched');

select * from finish();
rollback;
