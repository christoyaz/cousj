-- B47 core-invariants (design 03 §6, RC-23, T-INV-1; 06 §12): private.job_core_invariants(p_now) reports drift of the
-- core data and changes none. Crafted drift on the fixture trip T1 (a2800000-…01: one live seat B1 of U-ACC, its pending
-- pickup stop, seats_booked 1) and on T2 (a2800000-…02): a seat counter that disagrees with the live bookings, a live
-- booking with no pending stop, a live booking on a cancelled trip. One alert per kind to each active admin (ADM),
-- never per row, carrying the check and the row count only. The hold check (X6) is not in the job yet; the live-session
-- check (B38a, EB3) is tested in 52-live-ends. The fixture session LS1 is ended first: this file runs the job on dates
-- far past LS1's two hours, which the live-session check would count as drift. Fictitious rows only; everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(39);
set local search_path = "$user", public, extensions;

create function pg_temp.at(p_local text) returns timestamptz
language sql immutable as $$ select p_local::timestamp at time zone 'Asia/Beirut' $$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- The alerts one member has, as "check:rows", in order.
create function pg_temp.alerts(p_code text) returns text[]
language sql stable as $$
  select coalesce(array_agg((n.ctx ->> 'check') || ':' || (n.ctx ->> 'rows') order by n.ctx ->> 'check', n.created_at), '{}')
  from public.notifications as n where n.user_id = pg_temp.uid(p_code) and n.type = 'staff.core_invariants_red'
$$;
create function pg_temp.alert_count() returns integer
language sql stable as $$
  select count(*)::integer from public.notifications as n where n.type = 'staff.core_invariants_red'
$$;
-- A digest of the three tables the job reads, to prove that it writes none of them.
create function pg_temp.digest() returns text
language sql stable as $$
  select md5((select coalesce(string_agg(t::text, '|' order by t.id), '') from public.trips as t) || '#'
    || (select coalesce(string_agg(b::text, '|' order by b.id), '') from public.bookings as b) || '#'
    || (select coalesce(string_agg(s::text, '|' order by s.id), '') from public.trip_stops as s))
$$;
-- Crafted drift skips the transition triggers (02 §9), which refuse the very states the job looks for.
create function pg_temp.craft(p_sql text) returns void
language plpgsql as $$
begin
  alter table public.trips disable trigger user;
  alter table public.trip_stops disable trigger user;
  execute p_sql;
  alter table public.trips enable trigger user;
  alter table public.trip_stops enable trigger user;
end;
$$;
create function pg_temp.last_run() returns text
language sql stable as $$
  select r.rows || ' ' || coalesce(r.error, 'ok') || ' ' || (r.finished_at is not null)
  from private.job_runs as r where r.job = 'core-invariants' order by r.id desc limit 1
$$;

-- LS1 (the fixture's live session, metadata only) is ended by hand: no transition writes this.
alter table public.live_sessions disable trigger user;
update public.live_sessions set ended_at = now(), end_reason = 'cap' where ended_at is null;
alter table public.live_sessions enable trigger user;

-- The admin has a push token, so every alert also queues a push (03 §3.20).
insert into public.push_tokens (user_id, token, platform, app_version)
select p.user_id, 'ExponentPushToken[fixture-adm]', 'android', '1.0.0' from tests.personas as p where p.code = 'ADM';

-- 1. The function exists, is owner only and is scheduled nightly at 02:15 UTC (03 §6).
select has_function('private', 'job_core_invariants', array['timestamp with time zone'], 'private.job_core_invariants(timestamptz) exists');
select ok(not has_function_privilege('anon', 'private.job_core_invariants(timestamp with time zone)', 'execute'), 'anon may not run it');
select ok(not has_function_privilege('authenticated', 'private.job_core_invariants(timestamp with time zone)', 'execute'), 'authenticated may not run it');
select ok(not has_function_privilege('service_role', 'private.job_core_invariants(timestamp with time zone)', 'execute'), 'service_role may not run it');
select is((select count(*)::integer from cron.job as j where j.jobname = 'core-invariants' and j.schedule = '15 2 * * *'
    and j.command = 'select private.job_core_invariants(now())'), 1, 'one cron entry, 15 2 * * *');

-- 2. The fixtures hold: no drift, no alert, one job_runs row that finished clean.
select is(private.job_core_invariants(pg_temp.at('2027-06-28 05:15')), 0, 'the fixtures have no drift');
select is(pg_temp.alert_count(), 0, 'and raise no alert');
select is(pg_temp.last_run(), '0 ok true', 'the run is recorded: no kind found, no error, finished');

-- 3. T-INV-1: a crafted seat-counter drift (T1 says two seats, one live booking) is reported once, to the admin only.
update public.trips set seats_booked = 2 where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_core_invariants(pg_temp.at('2027-06-28 05:15')), 1, 'a seat counter drift is one kind found');
select is(pg_temp.alerts('ADM'), array['seat_counter:1'], 'the admin is alerted: seat_counter, one row');
select is(pg_temp.alerts('MOD'), '{}'::text[], 'a moderator is not alerted');
select is(pg_temp.alerts('U-DRV'), '{}'::text[], 'nor the driver of the trip');
select is(pg_temp.alerts('U-ACC'), '{}'::text[], 'nor its passenger');
select is(pg_temp.last_run(), '1 ok true', 'the run records one kind found');

-- 4. The alert carries the check and the number of rows, nothing else: no id, no name, no time.
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('ADM') and n.type = 'staff.core_invariants_red'),
  '{"check": "seat_counter", "rows": 1}'::jsonb, 'the alert holds exactly the check and the row count');
select is((select count(*)::integer from public.notifications as n
  where n.type = 'staff.core_invariants_red' and n.ctx::text ~* '[0-9a-f]{8}-[0-9a-f]{4}-'), 0, 'no id appears in it');

-- 5. A repeated or late run on the same Beirut day raises nothing again (T-JOB-3); the next day raises it again.
select private.job_core_invariants(pg_temp.at('2027-06-28 23:50'));
select is(pg_temp.alert_count(), 1, 'the same day again: still one alert');
select private.job_core_invariants(pg_temp.at('2027-06-29 05:15'));
select is(pg_temp.alert_count(), 2, 'the next Beirut day: a new alert');

-- 6. One alert per kind, never per row: T2 drifts as well, so the check finds two rows and raises one alert.
update public.trips set seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000002';
select is(private.job_core_invariants(pg_temp.at('2027-06-30 05:15')), 1, 'two drifting trips are still one kind');
select is((select n.ctx ->> 'rows' from public.notifications as n where n.user_id = pg_temp.uid('ADM')
  and n.type = 'staff.core_invariants_red' and n.dedupe_key like '%:2027-06-30:%'), '2', 'the alert counts the two rows');
select is((select count(*)::integer from public.notifications as n
  where n.type = 'staff.core_invariants_red' and n.dedupe_key like '%:2027-06-30:%'), 1, 'and there is one alert, not two');
-- The drift runs the other way too: a counter below the live bookings.
update public.trips set seats_booked = 0 where id = 'a2800000-0000-4000-8000-000000000002';
update public.trips set seats_booked = 0 where id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_core_invariants(pg_temp.at('2027-07-01 05:15')), 1, 'a counter below its live bookings is drift');
update public.trips set seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000001';

-- 7. A live booking with no pending stop. B1's pickup stop is removed; its seat counter still agrees.
select pg_temp.craft($q$update public.trip_stops set status = 'removed' where booking_id = 'a3300000-0000-4000-8000-000000000001'$q$);
select is(private.job_core_invariants(pg_temp.at('2027-07-02 05:15')), 1, 'a live booking with no pending stop is one kind');
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('ADM') and n.type = 'staff.core_invariants_red'
  and n.dedupe_key like '%:2027-07-02:%'), '{"check": "booking_without_stop", "rows": 1}'::jsonb, 'named booking_without_stop');
-- A boarded booking keeps its pending stop until it completes, so a done stop is the drift too.
select pg_temp.craft($q$update public.trip_stops set status = 'done' where booking_id = 'a3300000-0000-4000-8000-000000000001'$q$);
select is(private.job_core_invariants(pg_temp.at('2027-07-03 05:15')), 1, 'a done stop with the seat still live is drift');
select pg_temp.craft($q$update public.trip_stops set status = 'pending' where booking_id = 'a3300000-0000-4000-8000-000000000001'$q$);
-- A seat that ended has no stop to keep: U-CXL's cancelled booking (its stop is removed) is no drift.
select is(private.job_core_invariants(pg_temp.at('2027-07-04 05:15')), 0, 'the cancelled booking and its removed stop are no drift');

-- 8. A live booking on a cancelled trip (and on a lapsed one).
select pg_temp.craft($q$update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001'$q$);
select is(private.job_core_invariants(pg_temp.at('2027-07-05 05:15')), 1, 'a live booking on a cancelled trip is one kind');
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('ADM') and n.type = 'staff.core_invariants_red'
  and n.dedupe_key like '%:2027-07-05:%'), '{"check": "booking_on_ended_trip", "rows": 1}'::jsonb, 'named booking_on_ended_trip');
select pg_temp.craft($q$update public.trips set status = 'scheduled', cancelled_at = null where id = 'a2800000-0000-4000-8000-000000000001'$q$);
select pg_temp.craft($q$update public.trips set status = 'lapsed' where id = 'a2800000-0000-4000-8000-000000000001'$q$);
select is(private.job_core_invariants(pg_temp.at('2027-07-06 05:15')), 1, 'and on a lapsed trip');
select pg_temp.craft($q$update public.trips set status = 'scheduled', cancelled_at = null where id = 'a2800000-0000-4000-8000-000000000001'$q$);

-- 9. All three at once raise three alerts, one per kind, to every active admin and to no one else: a second admin
-- (MOD, made one here) is alerted, a suspended admin (U-SUS) is not.
insert into public.user_roles (user_id, role, granted_by, reason)
select pg_temp.uid(v.code), 'admin', pg_temp.uid('ADM'), 'fixture'
from (values ('MOD'), ('U-SUS')) as v (code) on conflict do nothing;
update public.trips set seats_booked = 2 where id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.craft($q$update public.trip_stops set status = 'removed' where booking_id = 'a3300000-0000-4000-8000-000000000001'$q$);
select pg_temp.craft($q$update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001'$q$);
select is(private.job_core_invariants(pg_temp.at('2027-07-07 05:15')), 3, 'three kinds of drift are three kinds found');
select is(pg_temp.last_run(), '3 ok true', 'recorded with three kinds');
select is((select array_agg(n.ctx ->> 'check' order by n.ctx ->> 'check') from public.notifications as n
  where n.user_id = pg_temp.uid('ADM') and n.type = 'staff.core_invariants_red' and n.dedupe_key like '%:2027-07-07:%'),
  array['booking_on_ended_trip', 'booking_without_stop', 'seat_counter'], 'the admin has one alert per kind');
select is((select count(*)::integer from public.notifications as n
  where n.user_id = pg_temp.uid('MOD') and n.type = 'staff.core_invariants_red' and n.dedupe_key like '%:2027-07-07:%'), 3,
  'the second admin has the same three');
select is(pg_temp.alerts('U-SUS'), '{}'::text[], 'a suspended admin has none');
select is((select count(*)::integer from public.notifications as n
  where n.type = 'staff.core_invariants_red' and n.dedupe_key like '%:2027-07-07:%'), 6, 'six alerts in all: three kinds, two admins');

-- 10. The job only reports: the trips, bookings and stops are what they were.
create temp table before_digest as select pg_temp.digest() as d;
select private.job_core_invariants(pg_temp.at('2027-07-08 05:15'));
select is(pg_temp.digest(), (select d from before_digest), 'a run with drift writes no trip, booking or stop');

-- 11. The alert is a staff push in the catalogue, with the generic lock-screen text and no ids in the payload.
select is(private.push_catalogue('staff.core_invariants_red'), '{"push": true, "priority": "normal", "generic_key": "push.staff"}'::jsonb,
  'staff.core_invariants_red pushes the generic staff text');
select is(private.push_catalogue('staff.wallet_invariants_red'), '{"push": true, "priority": "normal", "generic_key": "push.staff"}'::jsonb,
  'the wallet alert keeps its own row');
select is((select array_agg(distinct o.generic_key) from private.notification_outbox as o
  where o.event_type = 'staff.core_invariants_red'), array['push.staff'], 'every queued push of it carries the generic key only');

select * from finish();
rollback;
