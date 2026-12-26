-- B36 part 5c (design 03 §6 `route-retry`, 04 §3.3.4, 01 §10.1): the job that wakes trip-quote's recompute sweep every
-- ten minutes while a future trip's route needs one, and the wake's catalogue with `trip-quote`. The sweep itself
-- (which trips, the back-off) is 81-route-recompute-sweep's; this file proves the schedule, the catalogue, that no
-- wake is sent for nothing, and that a wake that cannot be queued is an error in job_runs. Fictitious rows only;
-- everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(41);
set local search_path = "$user", public, extensions;
-- trips_touch stamps updated_at on every update; the cases below set it by hand (rolled back with the rest).
alter table public.trips disable trigger trips_touch;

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
update public.trips set route_status = 'stale', updated_at = now() - interval '2 hours' where id = 'a2800000-0000-4000-8000-000000000001';
delete from private.job_runs where job = 'route-retry';
select is(private.job_route_retry(now()), 2, 'a stale route wakes trip-quote (pg_net sends it after a commit; this rolls back), and the run says it woke for a stale route (2)');
select is((select r.error from private.job_runs as r where r.job = 'route-retry'), null, 'with no error');
select is((select count(*) from net.http_request_queue as q where q.url = 'http://functions.test/trip-quote'), 1::bigint,
  'the wake queued is for trip-quote, at the address in Vault');
select is((select count(*) from net.http_request_queue as q where q.url <> 'http://functions.test/trip-quote'), 0::bigint,
  'and for no other function');
select is(private.job_route_retry(now() + interval '100 days'), 0, 'at a clock after the trip left there is nothing to wake for (p_now)');

-- 3b. A wake that is queued but never clears a stale route (the function answering 403 or 500 never reaches job_runs): a
-- wake for a stale route in every run of the last hour is a backlog, the run says so (the wake is still sent). Estimated
-- routes wait for OSRM and may stay candidates for as long as it is missing: they never make a backlog.
create function pg_temp.prior_runs(n integer, minutes_apart integer, p_rows integer) returns void language sql as $f$
  insert into private.job_runs (job, started_at, finished_at, rows)
  select 'route-retry', now() - make_interval(mins => minutes_apart * g), now() - make_interval(mins => minutes_apart * g) + interval '1 second', p_rows
  from generate_series(1, n) as g
$f$;
create function pg_temp.last_error() returns text language sql as $f$
  select r.error from private.job_runs as r where r.id = (select max(i.id) from private.job_runs as i where i.job = 'route-retry')
$f$;
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
select is(private.job_route_retry(now()), 2, 'five earlier runs woke for a stale route and this one does too: the wake is still sent');
select is(pg_temp.last_error(), 'backlog', 'and the run says backlog');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(4, 10, 2);
select private.job_route_retry(now());
select is(pg_temp.last_error(), null, 'with only four earlier wakes it is not a backlog yet');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(4, 10, 2);
select pg_temp.prior_runs(1, 25, 0);
select private.job_route_retry(now());
select is(pg_temp.last_error(), null, 'one earlier run in the hour that sent no wake clears the count');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 1);
select private.job_route_retry(now());
select is(pg_temp.last_error(), null, 'earlier wakes for estimated routes only (rows 1) are not a stale route that stays');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(6, 20, 2);
select private.job_route_retry(now());
select is(pg_temp.last_error(), null, 'earlier wakes older than an hour (20 minutes apart: only three are in it) do not count');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
insert into private.job_runs (job, started_at, rows) values ('route-retry', now() - interval '5 minutes', 0);
select private.job_route_retry(now());
select is(pg_temp.last_error(), 'backlog', 'a run that never finished is not counted (the five finished runs still make a backlog)');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
update public.trips set updated_at = now() - interval '6 days' where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_route_retry(now() - interval '5 days'), 2, 'five days back the route had been stale for a day: a wake for a stale route');
select is(pg_temp.last_error(), null, 'the hour is counted back from p_now (the earlier runs are after that p_now, so none counts)');
update public.trips set updated_at = now() - interval '2 hours' where id = 'a2800000-0000-4000-8000-000000000001';
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
update public.trips set route_status = 'estimated' where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_route_retry(now()), 1, 'an estimated route wakes trip-quote too, and the run says 1');
select is(pg_temp.last_error(), null, 'and is never a backlog, however long it stays a candidate');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_route_retry(now()), 0, 'with the route ready again after five wakes nothing is sent');
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';

-- 3c. The window is 65 minutes: five earlier runs 12 minutes apart (all inside it) make a backlog, five 15 minutes apart
-- (the oldest at 75) do not.
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 12, 2);
select private.job_route_retry(now());
select is(pg_temp.last_error(), 'backlog', 'five earlier wakes 12 minutes apart, all within the hour, are a backlog');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 15, 2);
select private.job_route_retry(now());
select is(pg_temp.last_error(), null, 'five earlier wakes 15 minutes apart reach back 75 minutes: only four are in the window');

-- 3d. A route stale for under an hour is a stop removed just now: a wake for it says 1 and is never a backlog (six
-- different trips in six runs raise nothing); at exactly an hour it counts.
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
update public.trips set updated_at = now() - interval '59 minutes' where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_route_retry(now()), 1, 'a route stale for 59 minutes wakes trip-quote and the run says 1');
select is(pg_temp.last_error(), null, 'and is never a backlog');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
update public.trips set updated_at = now() - interval '1 hour' where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_route_retry(now()), 2, 'a route stale for exactly an hour counts');
update public.trips set updated_at = now() - interval '2 hours' where id = 'a2800000-0000-4000-8000-000000000001';

-- 3e. A recompute quote stored for this route in the last hour shows the function answered (the apply may drop it, an
-- estimate over a promise or an overlap): not a refusing function, so not a backlog. An old quote, one of another mode or
-- one of an older route version proves nothing.
create function pg_temp.quote(p_mode text, p_version_delta integer, p_age interval) returns void language sql as $f$
  insert into private.route_quotes (trip_id, route_version, mode, requested_by, inputs_hash, stops, route_line,
    distance_m, duration_s, detour_m, detour_s, provider, estimated, created_at, expires_at)
  select t.id, t.route_version + p_version_delta, p_mode, t.driver_id, repeat('a', 64), '[]'::jsonb,
    'SRID=4326;LINESTRING(35.5 33.9, 35.6 33.95)'::extensions.geography, 1000, 100, 0, 0, 'fallback', true,
    now() - p_age, now() + interval '1 hour'
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$f$;
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
select pg_temp.quote('recompute', 0, interval '30 minutes');
select is(private.job_route_retry(now()), 1, 'a stale route with a recompute quote of the last hour wakes the function and the run says 1');
select is(pg_temp.last_error(), null, 'and is not a backlog: the function answered');
delete from private.route_quotes where trip_id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.quote('recompute', 0, interval '61 minutes');
select pg_temp.quote('edit', 0, interval '1 minute');
select pg_temp.quote('recompute', -1, interval '1 minute');
delete from private.job_runs where job = 'route-retry';
select pg_temp.prior_runs(5, 10, 2);
select private.job_route_retry(now());
select is(pg_temp.last_error(), 'backlog', 'a recompute quote older than an hour, an edit quote and a quote of an older route version prove nothing');
delete from private.route_quotes where trip_id = 'a2800000-0000-4000-8000-000000000001';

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
