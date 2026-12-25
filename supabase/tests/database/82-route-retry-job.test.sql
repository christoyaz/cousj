-- B36 part 5c (design 03 §6 `route-retry`, 04 §3.3.4, 01 §10.1): the job that wakes trip-quote's recompute sweep every
-- ten minutes while a future trip's route needs one, and the wake's catalogue with `trip-quote`. The sweep itself
-- (which trips, the back-off) is 81-route-recompute-sweep's; this file proves the schedule, the catalogue, that no
-- wake is sent for nothing, and that a wake that cannot be queued is an error in job_runs. Fictitious rows only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

-- 1. The schedule and the catalogue.
select is((select j.schedule from cron.job as j where j.jobname = 'route-retry'), '8-59/10 * * * *',
  'route-retry runs every ten minutes, at minute 8 (03 §6, IX-34)');
select is((select j.command from cron.job as j where j.jobname = 'route-retry'), 'select private.job_route_retry(now())',
  'and takes the clock as now()');
select is(private.call_function('trip-quote'), null::bigint,
  'trip-quote is a name the wake knows (no address in Vault, so nothing is queued)');
select throws_ok($$select private.call_function('trip-quotes')$$, 'PT400', 'invalid_input', 'any other name is still refused');
select throws_ok($$select private.call_function('trip-quote ')$$, 'PT400', 'invalid_input', 'and the match is exact');
select is(private.call_function('notify-dispatch'), null::bigint, 'the earlier names still work');
select is(private.call_function('push-receipts'), null::bigint, 'push-receipts too');
select is(private.call_function('export-sweep'), null::bigint, 'and export-sweep');

-- 2. Nothing to recompute: no wake, no error. The fixtures' trips are ready.
delete from private.job_runs where job = 'route-retry';
select vault.create_secret('http://functions.test', 'internal_functions_url', 'B36 pgTAP only; rolled back');
select vault.create_secret('fictitious-b36-secret-0123456789abcdef', 'internal_functions_secret', 'B36 pgTAP only; rolled back');
select is(private.job_route_retry(now()), 0, 'with every route ready the job wakes nothing');
select is((select r.error from private.job_runs as r where r.job = 'route-retry'), null, 'and says nothing is wrong');
select isnt((select r.finished_at from private.job_runs as r where r.job = 'route-retry'), null, 'the run is closed');

-- 3. A stale route: the wake is queued.
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';
delete from private.job_runs where job = 'route-retry';
select is(private.job_route_retry(now()), 1, 'a stale route wakes trip-quote (pg_net sends it after a commit; this rolls back)');
select is((select r.error from private.job_runs as r where r.job = 'route-retry'), null, 'with no error');
select is((select count(*) from net.http_request_queue as q where q.url = 'http://functions.test/trip-quote'), 1::bigint,
  'the wake queued is for trip-quote, at the address in Vault');
select is((select count(*) from net.http_request_queue as q where q.url <> 'http://functions.test/trip-quote'), 0::bigint,
  'and for no other function');
select is(private.job_route_retry(now() + interval '100 days'), 0, 'at a clock after the trip left there is nothing to wake for (p_now)');

-- 3b. A wake that is queued but never clears the work (the function answering 403 or 500 never reaches job_runs): a wake in
-- every run of the last hour is a backlog, the run says so (the wake is still sent). The trip above is still stale.
create function pg_temp.prior_runs(n integer, minutes_apart integer, p_rows integer) returns void language sql as $f$
  insert into private.job_runs (job, started_at, finished_at, rows)
  select 'route-retry', now() - make_interval(mins => minutes_apart * g), now() - make_interval(mins => minutes_apart * g) + interval '1 second', p_rows
  from generate_series(1, n) as g
$f$;
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 1);
select is(private.job_route_retry(now()), 1, 'five earlier runs sent a wake and this one does too: the wake is still sent');
select is((select r.error from private.job_runs as r where r.job = 'route-retry' and r.id = (select max(i.id) from private.job_runs as i)), 'backlog',
  'and the run says backlog (a wake in every run of the last hour)');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(4, 10, 1);
select is(private.job_route_retry(now()), 1, 'with only four earlier wakes');
select is((select r.error from private.job_runs as r where r.job = 'route-retry' and r.id = (select max(i.id) from private.job_runs as i)), null,
  'the run is not a backlog yet');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(4, 10, 1);
select pg_temp.prior_runs(1, 25, 0);
select private.job_route_retry(now());
select is((select r.error from private.job_runs as r where r.job = 'route-retry' and r.id = (select max(i.id) from private.job_runs as i)), null,
  'one earlier run in the hour that sent no wake clears the count');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(6, 20, 1);
select private.job_route_retry(now());
select is((select r.error from private.job_runs as r where r.job = 'route-retry' and r.id = (select max(i.id) from private.job_runs as i)), null,
  'earlier wakes older than an hour (20 minutes apart: only three are in it) do not count');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 1);
update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_route_retry(now()), 0, 'with the route ready again after five wakes nothing is sent');
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';

-- 4. A wake that cannot be queued is an error, never a quiet success.
delete from vault.secrets where name in ('internal_functions_url', 'internal_functions_secret');
delete from private.job_runs where job = 'route-retry';
select is(private.job_route_retry(now()), 0, 'with no address or secret in Vault the wake queues nothing');
select is((select r.error from private.job_runs as r where r.job = 'route-retry'), 'wake: not_configured', 'and the run says so');

-- 4b. A fault in the wake itself is recorded by its sqlstate (never its message), and the run still closes.
create or replace function private.recompute_candidates(p_now timestamptz, p_limit integer default 20) returns jsonb
language plpgsql as $f$ begin raise exception 'fictitious fault with a message that must not be recorded' using errcode = 'PT500'; end $f$;
delete from private.job_runs where job = 'route-retry';
select is(private.job_route_retry(now()), 0, 'a fault while reading the work wakes nothing and does not raise');
select is((select r.error from private.job_runs as r where r.job = 'route-retry'), 'wake: PT500', 'and the run holds the sqlstate only');

-- 5. Nobody else may run it.
select is((select count(*) from information_schema.routine_privileges as p
  where p.routine_schema = 'private' and p.routine_name = 'job_route_retry'
    and p.grantee in ('PUBLIC', 'public', 'anon', 'authenticated', 'service_role')), 0::bigint,
  'no role but the owner may execute the job');

select * from finish();
rollback;
