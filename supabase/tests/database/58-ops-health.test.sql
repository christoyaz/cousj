-- B16a part 4, ops-health's snapshot (design 01 §14.5; 03 §6): svc.ops_health(p_now) gives counts and times
-- only, never a member's data: the oldest due push row's wait, the dead push rows of 24 hours, and per pg_cron
-- job its schedule, its last success (private.job_runs) and its failures of 24 hours. The function decides
-- what is stale (supabase/functions/ops-health). Driven by p_now; fictitious people only; it all rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

create function pg_temp.job(p_snapshot jsonb, p_job text) returns jsonb
language sql immutable as $$
  select j from jsonb_array_elements(p_snapshot -> 'jobs') as j where j ->> 'job' = p_job
$$;

-- A push row for U-ACC, due at p_due, with p_status, created p_created.
create function pg_temp.push_row(p_key text, p_status text, p_due timestamptz, p_created timestamptz) returns void
language plpgsql as $$
declare
  v_note uuid;
begin
  insert into public.notifications (user_id, type)
  values ((select p.user_id from tests.personas as p where p.code = 'U-ACC'), 'request.created')
  returning id into v_note;
  insert into private.notification_outbox
    (notification_id, recipient_id, event_type, generic_key, dedupe_key, status, next_attempt_at, created_at)
  values (v_note, (select p.user_id from tests.personas as p where p.code = 'U-ACC'), 'request.created',
    'push.request_created', p_key, p_status::public.outbox_status, p_due, p_created);
end;
$$;

-- 1. Who may call it: service_role only (the generated supabase/tests/rpc test checks every persona).
select ok(has_function_privilege('service_role', 'svc.ops_health(timestamp with time zone)', 'execute'),
  'service_role may call svc.ops_health');
select ok(not has_function_privilege('authenticated', 'svc.ops_health(timestamp with time zone)', 'execute'),
  'a member may not');
select ok((select p.prosecdef and p.proconfig @> array['search_path=""']
  from pg_catalog.pg_proc as p where p.oid = 'svc.ops_health(timestamp with time zone)'::regprocedure),
  'security definer with an empty search_path (03 §1.1)');

-- 2. The outbox: nothing due waits 0 seconds; the oldest due row sets the lag; rows not yet due do not count.
delete from private.notification_outbox;
select is((svc.ops_health('2026-12-15 18:00:00+00') ->> 'outbox_lag_s')::numeric, 0::numeric,
  'an empty outbox has no lag');
select pg_temp.push_row('b16a:due', 'pending', '2026-12-15 17:55:00+00', '2026-12-15 17:55:00+00');
select pg_temp.push_row('b16a:retry', 'failed', '2026-12-15 17:58:00+00', '2026-12-15 17:50:00+00');
select pg_temp.push_row('b16a:later', 'pending', '2026-12-15 19:00:00+00', '2026-12-15 17:00:00+00');
select is((svc.ops_health('2026-12-15 18:00:00+00') ->> 'outbox_lag_s')::numeric, 300::numeric,
  'the oldest due row (pending or to retry) has waited 300 s; a later one does not count');
select pg_temp.push_row('b16a:dead-new', 'dead', '2026-12-15 10:00:00+00', '2026-12-15 10:00:00+00');
select pg_temp.push_row('b16a:dead-old', 'dead', '2026-12-13 10:00:00+00', '2026-12-13 10:00:00+00');
select is((svc.ops_health('2026-12-15 18:00:00+00') ->> 'outbox_failed_24h')::int, 1,
  'one push row created in the last 24 hours has given up (the older one is not counted)');

-- 3. The jobs: every pg_cron job with its schedule; the last success and the failures come from job_runs.
delete from private.job_runs;
select is(pg_temp.job(svc.ops_health('2026-12-15 18:00:00+00'), 'outbox-sweep') - 'last_success_at',
  '{"job": "outbox-sweep", "schedule": "* * * * *", "active": true, "failed_24h": 0}'::jsonb,
  'outbox-sweep is listed with its schedule, active, no failures');
select is(pg_temp.job(svc.ops_health('2026-12-15 18:00:00+00'), 'outbox-sweep') -> 'last_success_at',
  'null'::jsonb, 'a job that never succeeded has a null last success');
insert into private.job_runs (job, started_at, finished_at, rows, error) values
  ('push-receipts', '2026-12-15 17:41:00+00', '2026-12-15 17:41:01+00', 2, null),
  ('push-receipts', '2026-12-15 17:56:00+00', null, null, null),
  ('push-receipts', '2026-12-15 17:26:00+00', '2026-12-15 17:26:01+00', null, 'svc_failed'),
  ('push-receipts', '2026-12-14 10:00:00+00', '2026-12-14 10:00:01+00', null, 'svc_failed'),
  ('push-receipts', '2026-12-15 18:30:00+00', '2026-12-15 18:30:01+00', 1, null);
select is((pg_temp.job(svc.ops_health('2026-12-15 18:00:00+00'), 'push-receipts') ->> 'last_success_at')::timestamptz,
  '2026-12-15 17:41:01+00'::timestamptz,
  'the last success is the newest finished run with no error, up to p_now (an unfinished run is not one)');
select is((pg_temp.job(svc.ops_health('2026-12-15 18:00:00+00'), 'push-receipts') ->> 'failed_24h')::int, 1,
  'one failed run in the last 24 hours');

-- pg_cron's own record: a job that raised an uncaught error rolled back its job_runs row, so this is the only
-- trace. One failed run inside 24 hours counts (on top of the job_runs one above), an older one and a succeeded one
-- do not.
insert into cron.job_run_details (jobid, runid, status, start_time, end_time)
select j.jobid, 9000000 + n, v.status, v.started, v.started + interval '1 second'
from cron.job as j,
  (values (1, 'failed', '2026-12-15 17:30:00+00'::timestamptz), (2, 'failed', '2026-12-14 10:00:00+00'::timestamptz),
    (3, 'succeeded', '2026-12-15 17:31:00+00'::timestamptz)) as v(n, status, started)
where j.jobname = 'push-receipts';
select is((pg_temp.job(svc.ops_health('2026-12-15 18:00:00+00'), 'push-receipts') ->> 'failed_24h')::int, 2,
  'a failed pg_cron run of the last 24 hours counts too (an older or a succeeded one does not)');

-- 4. Nothing about a member: only these keys, and no job command text.
select is((select array_agg(k order by k) from jsonb_object_keys(svc.ops_health('2026-12-15 18:00:00+00')) as k),
  array['host', 'jobs', 'outbox_failed_24h', 'outbox_lag_s'], 'only counts, times and job names');
select ok(not (svc.ops_health('2026-12-15 18:00:00+00')::text ~ '(select|perform|private\.job_)'),
  'no job command text');

select * from finish();
rollback;
