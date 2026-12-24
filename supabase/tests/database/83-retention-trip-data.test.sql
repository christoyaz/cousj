-- B43 part 7d (design 02 §10.1; 08 §20.4, §20.7; T-RET-01): three steps of the nightly privacy-retention job.
-- Locations: exact points go 30 days after the trip, saved route calculations after a day, unpinned cached routes
-- unused for 30 days, passenger requests 7 days after they were needed, ended series after 30 days. Requests: ride
-- requests that came to nothing go after 30 days. Trip events: live sessions and arrival events go 30 days after the
-- trip unless an open report or contest names it. On the fixtures' T1. Fictitious people only.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(50);
set local search_path = "$user", public, extensions;

create function pg_temp.t1() returns uuid
language sql immutable as $$ select 'a2800000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.points() returns text
language sql volatile as $$
  select concat_ws(' ',
    (select count(t.home_pin) + count(t.route_line) from public.trips as t where t.id = pg_temp.t1()),
    (select count(s.point) from public.trip_stops as s where s.trip_id = pg_temp.t1()),
    (select count(q.pickup_point) from public.ride_requests as q where q.trip_id = pg_temp.t1()))
$$;
create function pg_temp.events() returns text
language sql volatile as $$
  select concat_ws(' ',
    (select count(*) from public.live_sessions as l where l.trip_id = pg_temp.t1()),
    (select count(*) from public.arrival_events as a where a.trip_id = pg_temp.t1()))
$$;

alter table public.trips disable trigger user;
alter table public.bookings disable trigger user;
alter table public.ride_requests disable trigger user;
alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.passenger_requests disable trigger user;
-- T1 completed now; its end is the clock every "30 days" below counts from.
update public.bookings set status = 'completed', completed_at = now()
where trip_id = pg_temp.t1() and status in ('confirmed', 'boarded');
update public.trips set status = 'completed', completed_at = now() where id = pg_temp.t1();
create temp table before_ as select pg_temp.points() as points, pg_temp.events() as events, now() as ended,
  (select count(*) from public.trip_stops where trip_id <> pg_temp.t1() and point is not null) as other_points;
select ok((select points from before_) !~ '(^| )0( |$)', 'T1 starts with a pin, stop points and request points');
select ok((select events from before_) !~ '(^| )0( |$)', 'and with a live session and arrival events');

-- 1. Exact points, 30 days after the trip.
savepoint points;
select private.job_retention_locations((select ended from before_) + interval '719 hours');
select is(pg_temp.points(), (select points from before_), 'points stay for 30 days');
select private.job_retention_locations((select ended from before_) + interval '721 hours');
select is(pg_temp.points(), '0 0 0', 'then no exact point of T1 is left');
select is((select t.home_label from public.trips as t where t.id = pg_temp.t1()), 'Kaslik', 'its label stays');
select is((select count(*) from public.trip_stops where trip_id <> pg_temp.t1() and point is not null),
  (select other_points from before_), 'a trip not yet ended keeps its points');
select is(private.job_retention_locations((select ended from before_) + interval '721 hours'), 0, 'a second run');
rollback to savepoint points;

-- 2. Saved route calculations, a day.
savepoint quotes;
create temp table q_ as select count(*)::int as n, max(created_at) as newest, min(created_at) as oldest
  from private.route_quotes;
select ok((select n from q_) > 0, 'the fixtures have saved calculations');
select private.job_retention_locations((select oldest from q_) + interval '23 hours');
select is((select count(*)::int from private.route_quotes), (select n from q_), 'kept for a day');
select private.job_retention_locations((select newest from q_) + interval '25 hours');
select is((select count(*)::int from private.route_quotes), 0, 'then deleted');
rollback to savepoint quotes;

-- 3. Cached routes: unpinned and unused for 30 days.
savepoint cache;
insert into private.route_cache (key, route_line, distance_m, duration_s, legs, source, pinned, last_used_at)
select repeat(k.key, 64), t.route_line, 1, 1, '[]', 'osrm', k.pinned, now() - k.age
from public.trips as t,
  (values ('a', false, interval '31 days'), ('b', true, interval '31 days'), ('c', false, interval '1 day'))
    as k(key, pinned, age)
where t.id = pg_temp.t1();
select private.job_retention_locations(now());
select is((select string_agg(left(key, 1), ',' order by key) from private.route_cache
  where key in (repeat('a', 64), repeat('b', 64), repeat('c', 64))), 'b,c', 'only the unpinned, unused route goes');
rollback to savepoint cache;

-- 4. Passenger requests, 7 days after they were needed; one an open invite still hangs on waits.
create temp table p_ as select p.id, p.needed_at from public.passenger_requests as p
order by p.needed_at desc limit 1;
savepoint passengers;
select private.job_retention_locations((select needed_at from p_) + interval '167 hours');
select ok(exists (select 1 from public.passenger_requests where id = (select id from p_)), 'kept for 7 days');
select private.job_retention_locations((select needed_at from p_) + interval '169 hours');
select ok(not exists (select 1 from public.passenger_requests where id = (select id from p_)), 'then deleted');
rollback to savepoint passengers;
savepoint invite;
update public.ride_requests set kind = 'invite', status = 'pending', passenger_request_id = (select id from p_)
where id = (select id from public.ride_requests where booking_id is null order by id limit 1);
select lives_ok($$ select private.job_retention_locations((select needed_at from p_) + interval '169 hours') $$,
  'a pending invite does not fail the step');
select ok(exists (select 1 from public.passenger_requests where id = (select id from p_)), 'and keeps its request');
rollback to savepoint invite;

-- 5. An ended series, 30 days after it ended.
savepoint series;
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_line, route_distance_m,
  route_duration_s, status, ended_at)
select 'a2900000-0000-4000-8000-000000000000', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, '{1}',
  '07:30', '07:55', 3, '2026-11-30', t.route_line, t.route_distance_m, t.route_duration_s, 'ended', now()
from public.trips as t where t.id = pg_temp.t1();
select private.job_retention_locations(now() + interval '719 hours');
select ok(exists (select 1 from public.trip_series where id = 'a2900000-0000-4000-8000-000000000000'), 'kept');
select private.job_retention_locations(now() + interval '721 hours');
select ok(not exists (select 1 from public.trip_series where id = 'a2900000-0000-4000-8000-000000000000'), 'gone');
rollback to savepoint series;

-- 5b. Standing seats (B37): an ended one loses its pickup point after 30 days and is deleted at 12 Beirut months;
-- an active or paused one is left alone.
savepoint seats;
alter table public.bookings enable trigger user;
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_line, route_distance_m,
  route_duration_s)
select 'a2900000-0000-4000-8000-000000000000', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label,
  '{1,2,3}', '07:30', '07:55', 3, '2026-11-30', t.route_line, t.route_distance_m, t.route_duration_s
from public.trips as t where t.id = pg_temp.t1();
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_point, pickup_label,
  pickup_offset_s, status, ended_at)
select x.id::uuid, 'a2900000-0000-4000-8000-000000000000', b.passenger_id, b.driver_id, x.weekday, t.home_pin,
  'Kaslik', 0, x.status::public.series_booking_status, case when x.status = 'ended' then now() end
from (select * from public.bookings where trip_id = pg_temp.t1() and passenger_id is not null order by id limit 1) as b
  join public.trips as t on t.id = b.trip_id,
  (values ('a2a00000-0000-4000-8000-000000000001', 1, 'ended'),
    ('a2a00000-0000-4000-8000-000000000002', 2, 'active'),
    ('a2a00000-0000-4000-8000-000000000003', 3, 'paused')) as x(id, weekday, status);
update public.bookings set series_booking_id = 'a2a00000-0000-4000-8000-000000000001'
where id = (select id from public.bookings where trip_id = pg_temp.t1() and passenger_id is not null
  order by id limit 1);
create function pg_temp.seats() returns text
language sql volatile as $$
  select string_agg(s.status::text || ':' || (s.pickup_point is not null)::int, ' ' order by s.weekday)
  from public.series_bookings as s where s.series_id = 'a2900000-0000-4000-8000-000000000000'
$$;
create temp table year_ as
  select ((now() at time zone 'Asia/Beirut') + interval '12 months') at time zone 'Asia/Beirut' as due;
select is(pg_temp.seats(), 'ended:1 active:1 paused:1', 'three seats, each with a pickup point');
select private.job_retention_locations(now() + interval '719 hours');
select is(pg_temp.seats(), 'ended:1 active:1 paused:1', 'an ended seat keeps its point for 30 days');
select private.job_retention_locations(now() + interval '720 hours');
select is(pg_temp.seats(), 'ended:0 active:1 paused:1', 'then loses it; active and paused seats keep theirs');
select private.job_retention_locations((select due from year_) - interval '1 hour');
select is(pg_temp.seats(), 'ended:0 active:1 paused:1', 'an ended seat stays for 12 months');
select private.job_retention_locations((select due from year_));
select is(pg_temp.seats(), 'active:1 paused:1', 'then it is deleted; active and paused seats stay');
select is((select count(*)::int from public.bookings
  where series_booking_id = 'a2a00000-0000-4000-8000-000000000001'), 0, 'and its bookings stay without the link');
rollback to savepoint seats;

-- A declined request keeps a new one between the pair away, so the cool-down is at most the 30 days it is kept.
select is((select s.value_schema ->> 'maximum' from public.app_settings as s
  where s.key = 'request.decline_cooldown_days'), '30', 'the cool-down is at most 30 days');
select ok(not private.value_matches('31', (select s.value_schema from public.app_settings as s
  where s.key = 'request.decline_cooldown_days')), 'and 31 is refused');

-- 6. Requests that came to nothing, 30 days after they were decided or expired.
create function pg_temp.left_requests(p_status public.ride_request_status, p_after interval) returns integer
language plpgsql volatile as $$
begin
  update public.ride_requests set status = p_status, decided_at = now(), booking_id =
    case when p_status = 'accepted' then 'a3300000-0000-4000-8000-000000000001'::uuid end;
  perform private.job_retention_requests(now() + p_after);
  return (select count(*)::int from public.ride_requests);
end;
$$;
create function pg_temp.undecided(p_status public.ride_request_status) returns integer
language plpgsql volatile as $$
begin
  update public.ride_requests set status = p_status, decided_at = null, booking_id = null, expires_at = now();
  perform private.job_retention_requests(now() + interval '721 hours');
  return (select count(*)::int from public.ride_requests);
end;
$$;
create temp table r_ as select count(*)::int as n from public.ride_requests;
select ok((select n > 0 from r_), 'the fixtures have requests');
savepoint requests;
select is(pg_temp.left_requests('declined', '719 hours'), (select n from r_), 'kept for 30 days');
select is(pg_temp.left_requests('declined', '721 hours'), 0, 'then a declined one goes');
rollback to savepoint requests;
select is(pg_temp.left_requests('withdrawn', '721 hours'), 0, 'a withdrawn one');
rollback to savepoint requests;
select is(pg_temp.left_requests('expired', '721 hours'), 0, 'an expired one');
rollback to savepoint requests;
select is(pg_temp.left_requests('cancelled', '721 hours'), 0, 'a cancelled one');
rollback to savepoint requests;
select is(pg_temp.left_requests('accepted', '721 hours'), (select n from r_), 'an accepted one stays');
rollback to savepoint requests;
select is(pg_temp.undecided('expired'), 0, 'with no decision date, the expiry counts');
rollback to savepoint requests;
select is(pg_temp.undecided('pending'), (select n from r_), 'a pending request stays');
rollback to savepoint requests;

-- 7. Trip events, 30 days after the trip, unless a case is open.
create temp table kept_event_ as select * from public.arrival_events where trip_id = pg_temp.t1() limit 1;
savepoint events;
update public.disputes set status = 'withdrawn' where trip_id = pg_temp.t1();
update public.reports set status = 'dismissed', closed_at = now() where status in ('open', 'in_review', 'escalated');
select private.job_retention_trip_events((select ended from before_) + interval '719 hours');
select is(pg_temp.events(), (select events from before_), 'events stay for 30 days');
savepoint held;
update public.disputes set status = 'open' where trip_id = pg_temp.t1();
select is(private.job_retention_trip_events((select ended from before_) + interval '721 hours'), 0,
  'an open contest holds them');
rollback to savepoint held;
update public.reports set status = 'open', closed_at = null, trip_id = pg_temp.t1()
where id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_retention_trip_events((select ended from before_) + interval '721 hours'), 0,
  'so does an open report');
update public.reports set status = 'in_review', closed_at = null where id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_retention_trip_events((select ended from before_) + interval '721 hours'), 0, 'in review too');
update public.reports set status = 'escalated' where id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_retention_trip_events((select ended from before_) + interval '721 hours'), 0, 'and escalated');
update public.reports set status = 'dismissed', closed_at = now() where id = 'a3900000-0000-4000-8000-000000000001';
select private.job_retention_trip_events((select ended from before_) + interval '721 hours');
select is(pg_temp.events(), '0 0', 'then they go');
insert into public.arrival_events (trip_id, kind, source, client_ts, received_at, flags, evidence)
select 'a2800000-0000-4000-8000-000000000002', a.kind, a.source, a.client_ts, a.received_at, a.flags,
  a.evidence from kept_event_ as a;
select throws_ok($$ delete from public.arrival_events $$, 'PT403', 'forbidden', 'the append-only guard is back on');
rollback to savepoint events;

-- 8. Every way a trip ends. An arrived one (a case still open keeps it from completing) loses every exact point too;
-- one still running keeps everything.
savepoint arrived;
update public.trips set status = 'arrived', arrived_at = now(), completed_at = null where id = pg_temp.t1();
select private.job_retention_locations(now() + interval '721 hours');
select is(pg_temp.points(), '0 0 0', 'arrived: the pin goes too');
select is(private.job_retention_locations(now() + interval '721 hours'), 0, 'and a second run finds nothing');
rollback to savepoint arrived;
savepoint cancelled;
update public.trips set status = 'cancelled', completed_at = null, cancelled_at = now(), cancel_reason_code = 'other'
where id = pg_temp.t1();
select private.job_retention_locations(now() + interval '721 hours');
select is(pg_temp.points(), '0 0 0', 'cancelled');
rollback to savepoint cancelled;
savepoint lapsed;
update public.trips set status = 'lapsed', completed_at = null where id = pg_temp.t1();
select private.job_retention_locations(now() + interval '900 hours');
select is(pg_temp.points(), '0 0 0', 'lapsed');
rollback to savepoint lapsed;
savepoint running;
update public.trips set status = 'in_progress', completed_at = null where id = pg_temp.t1();
update public.disputes set status = 'withdrawn' where trip_id = pg_temp.t1();
update public.reports set status = 'dismissed', closed_at = now() where status in ('open', 'in_review', 'escalated');
select private.job_retention_locations(now() + interval '900 hours');
select private.job_retention_trip_events(now() + interval '900 hours');
select is(pg_temp.points() || ' / ' || pg_temp.events(),
  (select points || ' / ' || events from before_), 'a trip still running keeps everything');
rollback to savepoint running;

-- 9. The nightly job runs the three steps.
update public.disputes set status = 'withdrawn' where trip_id = pg_temp.t1();
update public.reports set status = 'dismissed', closed_at = now() where status in ('open', 'in_review', 'escalated');
update public.ride_requests set status = 'declined', decided_at = now(), booking_id = null;
select private.job_privacy_retention((select ended from before_) + interval '721 hours');
select is(pg_temp.points(), '0 0 0', 'privacy-retention runs the location step');
select is((select count(*)::int from public.ride_requests), 0, 'and the request step');
select is(pg_temp.events(), '0 0', 'and the trip-event step');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');

select * from finish();
rollback;
