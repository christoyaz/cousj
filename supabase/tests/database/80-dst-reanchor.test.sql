-- B29 (design 03 §1.5, §3.8, §6, DL-6; 09 RU-DST): private.job_dst_reanchor keeps a weekly trip at its Beirut wall
-- time when the zone's rules change after the occurrence was made. A database cannot swap its tzdata inside a test,
-- so "made under other rules" is planted as the same thing it leaves behind: a stored instant one hour away from
-- the wall time the trip was anchored at, written with the anchor's update trigger off. The job runs at fixed
-- instants of June 2027 (Beirut, UTC+3) on the fixture series S1 (U-DRV to CST, 07:30, by 07:55). Fictitious rows
-- only; everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(44);
set local search_path = "$user", public, extensions;

create function pg_temp.at(p_local text) returns timestamptz
language sql immutable as $$ select p_local::timestamp at time zone 'Asia/Beirut' $$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.s1() returns uuid
language sql immutable as $$ select 'a2900000-0000-4000-8000-000000000001'::uuid $$;
-- S1's occurrence of a date.
create function pg_temp.trip(p_date date) returns uuid
language sql stable as $$
  select t.id from public.trips as t where t.series_id = pg_temp.s1() and t.occurrence_date = p_date
$$;
create function pg_temp.hm(p_at timestamptz) returns text
language sql stable as $$ select to_char(p_at at time zone 'Asia/Beirut', 'MM-DD HH24:MI') $$;
-- An occurrence's departure, latest arrival, planned arrival and window end, in Beirut time.
create function pg_temp.times(p_date date) returns text
language sql stable as $$
  select concat_ws(' | ', pg_temp.hm(t.departure_at), pg_temp.hm(t.latest_arrival_at), pg_temp.hm(t.planned_arrival_at),
    pg_temp.hm(t.window_end_at)) from public.trips as t where t.id = pg_temp.trip(p_date)
$$;
create function pg_temp.stops(p_date date) returns text[]
language sql stable as $$
  select array_agg(concat_ws(' ', s.kind, pg_temp.hm(s.planned_eta_at), pg_temp.hm(s.promised_at)) order by s.seq)
  from public.trip_stops as s where s.trip_id = pg_temp.trip(p_date)
$$;
-- The occurrence as a job run under other rules would have left it: every instant moved by p_shift while the anchor
-- keeps the wall time.
create function pg_temp.drift(p_date date, p_shift interval) returns void
language plpgsql as $$
declare
  v_trip uuid := pg_temp.trip(p_date);
begin
  alter table public.trips disable trigger trips_anchor_update;
  update public.trips as t set departure_at = t.departure_at + p_shift, latest_arrival_at = t.latest_arrival_at + p_shift,
    planned_arrival_at = t.planned_arrival_at + p_shift, window_end_at = t.window_end_at + p_shift
  where t.id = v_trip;
  update public.trip_stops as s set planned_eta_at = s.planned_eta_at + p_shift, promised_at = s.promised_at + p_shift
  where s.trip_id = v_trip;
  alter table public.trips enable trigger trips_anchor_update;
end;
$$;
create function pg_temp.last_run() returns text
language sql stable as $$
  select r.rows || ' ' || coalesce(r.error, 'ok') from private.job_runs as r where r.job = 'dst-reanchor'
  order by r.id desc limit 1
$$;
create function pg_temp.told(p_code text) returns integer
language sql stable as $$
  select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid(p_code) and n.type = 'trip.edited'
$$;

select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 4, 'setup: S1 makes four occurrences');

-- 1. The anchor: each occurrence keeps the wall time it was made at.
select is((select array_agg(concat_ws(' ', to_char(a.local_departure, 'MM-DD HH24:MI'),
    to_char(a.local_latest_arrival, 'HH24:MI')) order by a.local_departure)
  from private.series_trip_times as a join public.trips as t on t.id = a.trip_id where t.series_id = pg_temp.s1()),
  array['06-28 07:30 07:55', '06-29 07:30 07:55', '07-01 07:30 07:55', '07-02 07:30 07:55'],
  'an anchor per occurrence, departure and latest arrival in Beirut wall time');
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select 'a2900000-0000-4000-8000-0000000000f0', '2027-06-30', t.driver_id, t.campus_id, t.direction, t.home_pin,
  t.home_label, pg_temp.at('2027-06-30 17:00'), pg_temp.at('2027-06-30 17:40'), pg_temp.at('2027-06-30 17:32'),
  pg_temp.at('2027-06-30 18:10'), 2
from public.trips as t where t.id = pg_temp.trip('2027-06-28');
select is((select count(*)::int from private.series_trip_times as a
  where a.trip_id = 'a2900000-0000-4000-8000-0000000000f0'), 0, 'and none for a one-off trip');

-- 2. Nothing moved, nothing to do.
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 0, 'occurrences on time are left alone');
select is(pg_temp.last_run(), '0 ok', 'the run is recorded');
select is((select max(t.edit_seq) from public.trips as t where t.series_id = pg_temp.s1()), 1, 'with no edit');

-- 3. A rule change: Tuesday's instants are an hour late. A seat (U-ACC) and a pending request (U-REQ) on it.
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, free_cancel_until)
select 'a2900000-0000-4000-8000-0000000000b1', t.id, pg_temp.uid('U-ACC'), t.driver_id, 'confirmed', 'Zouk',
  t.departure_at, t.window_end_at, pg_temp.at('2027-06-27 12:00'), t.edit_seq, pg_temp.at('2027-06-28 07:30')
from public.trips as t where t.id = pg_temp.trip('2027-06-29');
update public.trip_stops set seq = 2 where trip_id = pg_temp.trip('2027-06-29') and kind = 'destination';
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at)
values (pg_temp.trip('2027-06-29'), 1, 'pickup', pg_temp.uid('U-ACC'), 'a2900000-0000-4000-8000-0000000000b1',
  'SRID=4326;POINT(35.6176 33.9708)', 'Zouk', pg_temp.at('2027-06-29 07:41'), pg_temp.at('2027-06-29 07:41'));
update public.bookings set pickup_stop_id = (select s.id from public.trip_stops as s
  where s.booking_id = 'a2900000-0000-4000-8000-0000000000b1') where id = 'a2900000-0000-4000-8000-0000000000b1';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label,
  status, expires_at, created_at)
select 'a2900000-0000-4000-8000-0000000000c1', 'request', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'occurrence',
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', pg_temp.at('2027-06-29 01:00'),
  pg_temp.at('2027-06-28 04:00')
from public.trips as t where t.id = pg_temp.trip('2027-06-29');
select pg_temp.drift('2027-06-29', interval '1 hour');
select is(pg_temp.times('2027-06-29'), '06-29 08:30 | 06-29 08:55 | 06-29 08:52 | 06-29 09:25', 'setup: an hour late');

select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 1, 'one occurrence moves');
select is(pg_temp.times('2027-06-29'), '06-29 07:30 | 06-29 07:55 | 06-29 07:52 | 06-29 08:25',
  'back to its wall times: departure, latest arrival, planned arrival and window');
select is(pg_temp.stops('2027-06-29'),
  array['origin 06-29 07:30', 'pickup 06-29 07:41 06-29 07:41', 'destination 06-29 07:52'],
  'every stop and the pickup promise move with it');
select is((select t.edit_seq || ' ' || t.route_version || ' ' || t.occurrence_date || ' ' || t.detached
  from public.trips as t where t.id = pg_temp.trip('2027-06-29')), '2 2 2027-06-29 false',
  'a system edit: the next edit_seq and route version (a quote made before it is stale), same date, not detached');
select is((select c.actor || ' ' || coalesce(c.changed_by::text, 'nobody') || ' '
    || (select string_agg(k, ',' order by k) from jsonb_object_keys(c.fields) as k)
  from public.trip_changes as c where c.trip_id = pg_temp.trip('2027-06-29')),
  'system nobody departure_at,latest_arrival_at', 'the change is recorded as the system''s');
select is((select c.shifted_stops from public.trip_changes as c where c.trip_id = pg_temp.trip('2027-06-29')),
  '[{"booking_id": "a2900000-0000-4000-8000-0000000000b1", "shift_s": -3600}]'::jsonb, 'with the pickup that moved');
select is((select b.free_cancel_until from public.bookings as b where b.id = 'a2900000-0000-4000-8000-0000000000b1'),
  pg_temp.at('2027-06-29 07:30'), 'the seat can be cancelled free until the departure (DL-3)');
select is((select r.status || ' ' || pg_temp.hm(r.expires_at) from public.ride_requests as r
  where r.id = 'a2900000-0000-4000-8000-0000000000c1'), 'pending 06-28 16:00',
  'the pending request''s expiry is computed again (created + 12 h, DL-11)');
select is(pg_temp.told('U-ACC') || ' ' || pg_temp.told('U-REQ') || ' ' || pg_temp.told('U-DRV'), '1 1 0',
  'the passenger and the requester are told once; the driver is not (03 §3.8)');
select is((select n.ctx - 'trip_id' - 'campus_id' - 'driver_name' from public.notifications as n
  where n.user_id = pg_temp.uid('U-ACC') and n.type = 'trip.edited'),
  '{"direction": "to_campus", "edit_seq": 2, "changed": "departure_at,latest_arrival_at", "departure_at": "2027-06-29T04:30:00Z",
    "old_departure_at": "2027-06-29T05:30:00Z", "new_departure_at": "2027-06-29T04:30:00Z"}'::jsonb,
  'the notice has update_trip''s shape with the inbox''s times (the old and the new departure), and no place');
select is(pg_temp.last_run(), '1 ok', 'the run counts it');
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 0, 'a second run moves nothing');

-- 4. A driver's own time is theirs: the anchor follows the edit, so the job leaves it.
update public.trips set departure_at = pg_temp.at('2027-07-01 08:15'), latest_arrival_at = pg_temp.at('2027-07-01 08:45'),
  planned_arrival_at = pg_temp.at('2027-07-01 08:37'), window_end_at = pg_temp.at('2027-07-01 09:15')
where id = pg_temp.trip('2027-07-01');
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 0, 'an edited occurrence is not put back');
select pg_temp.drift('2027-07-01', interval '-1 hour');
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 1, 'but it too follows a rule change');
select is(pg_temp.times('2027-07-01'), '07-01 08:15 | 07-01 08:45 | 07-01 08:37 | 07-01 09:15', 'to the driver''s time');

-- An edit of one time adopts both as the driver saw them: a later run must not pull the other side back under the
-- new one (a latest arrival before the planned arrival, or before the departure).
savepoint one_side;
select pg_temp.drift('2027-07-02', interval '1 hour');
update public.trips set departure_at = pg_temp.at('2027-07-02 07:45'), window_end_at = pg_temp.at('2027-07-02 09:25')
where id = pg_temp.trip('2027-07-02');
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 0, 'the edited occurrence is the driver''s');
select is((select to_char(a.local_departure, 'HH24:MI') || ' ' || to_char(a.local_latest_arrival, 'HH24:MI')
  from private.series_trip_times as a where a.trip_id = pg_temp.trip('2027-07-02')), '07:45 08:55',
  'both sides anchored as they read after the edit');
rollback to savepoint one_side;

-- 5. Only future scheduled occurrences.
savepoint states;
select pg_temp.drift('2027-07-02', interval '1 hour');
update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'member'
where id = pg_temp.trip('2027-07-02');
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 0, 'a cancelled occurrence is left');
rollback to savepoint states;
savepoint past;
select pg_temp.drift('2027-07-02', interval '1 hour');
select is(private.job_dst_reanchor(pg_temp.at('2027-07-02 07:30')), 0,
  'one whose wall time has come is left to the trip day');
rollback to savepoint past;

-- 6. A move the driver's other trip refuses leaves that occurrence alone, says so, and the run goes on.
savepoint blocked;
select pg_temp.drift('2027-06-29', interval '1 hour');
select pg_temp.drift('2027-07-02', interval '1 hour');
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select 'a2900000-0000-4000-8000-0000000000f1', '2027-07-02', t.driver_id, t.campus_id, t.direction, t.home_pin,
  t.home_label, pg_temp.at('2027-07-02 06:40'), pg_temp.at('2027-07-02 07:20'), pg_temp.at('2027-07-02 07:10'),
  pg_temp.at('2027-07-02 07:50'), 2
from public.trips as t where t.id = pg_temp.trip('2027-07-02');
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 1, 'the other one still moves');
select is(pg_temp.times('2027-07-02'), '07-02 08:30 | 07-02 08:55 | 07-02 08:52 | 07-02 09:25', 'the blocked one stays');
select is(pg_temp.last_run(), '1 ' || pg_temp.trip('2027-07-02') || ': 23P01', 'named with the SQLSTATE only');
rollback to savepoint blocked;

-- A move later in the day may meet the driver's own next occurrence, not yet moved: both still end where they
-- belong in the one run.
savepoint chain;
-- Out of the series first: an occurrence that stays in one keeps its date.
select pg_temp.trip('2027-07-02') as moved \gset
update public.trips set series_id = null where id = :'moved';
update public.trips set departure_at = pg_temp.at('2027-06-29 08:30'), latest_arrival_at = pg_temp.at('2027-06-29 08:55'),
  planned_arrival_at = pg_temp.at('2027-06-29 08:52'), window_end_at = pg_temp.at('2027-06-29 09:25'),
  occurrence_date = '2027-07-09', series_id = pg_temp.s1()
where id = :'moved';
update private.series_trip_times set local_departure = '2027-06-29 08:30', local_latest_arrival = '2027-06-29 08:55'
where trip_id = pg_temp.trip('2027-07-09');
select pg_temp.drift('2027-06-29', interval '-1 hour');
select pg_temp.drift('2027-07-09', interval '-1 hour');
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 2, 'both move in one run');
select is(pg_temp.times('2027-06-29') || ' / ' || pg_temp.times('2027-07-09'),
  '06-29 07:30 | 06-29 07:55 | 06-29 07:52 | 06-29 08:25 / 06-29 08:30 | 06-29 08:55 | 06-29 08:52 | 06-29 09:25',
  'to their wall times');
select is(pg_temp.last_run(), '2 ok', 'with no error left');
rollback to savepoint chain;

-- The move is audited as the system's (03 §3.8 step 1); a move onto a seat of the driver's own is made and named.
savepoint seat;
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select 'a2900000-0000-4000-8000-0000000000f2', '2027-07-02', pg_temp.uid('U-ACC'), t.campus_id, t.direction, t.home_pin,
  t.home_label, pg_temp.at('2027-07-02 07:20'), pg_temp.at('2027-07-02 07:58'), pg_temp.at('2027-07-02 07:50'),
  pg_temp.at('2027-07-02 08:28'), 3
from public.trips as t where t.id = pg_temp.trip('2027-07-02');
select pg_temp.drift('2027-07-02', interval '5 hours');
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select 'a2900000-0000-4000-8000-0000000000b2', t.id, pg_temp.uid('U-DRV'), t.driver_id, 'confirmed', 'Kaslik',
  t.departure_at, t.window_end_at, pg_temp.at('2027-06-27 12:00'), t.edit_seq
from public.trips as t where t.id = 'a2900000-0000-4000-8000-0000000000f2';
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 1, 'it moves to the series time');
select is(pg_temp.last_run(), '1 ' || pg_temp.trip('2027-07-02') || ': seat_overlap', 'and the run names it');
select is((select count(*)::int from private.audit_log as l where l.action = 'trip.edit'
  and l.entity_id = pg_temp.trip('2027-07-02')::text and l.actor_id is null and l.actor_kind = 'system'), 1, 'audited with no member as actor');
rollback to savepoint seat;

-- The overlap is read once every move is made: a seat the driver holds on a trip that moves later in the same run is
-- no overlap.
savepoint late_seat;
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on)
select 'a2900000-0000-4000-8000-000000000007', pg_temp.uid('U-ACC'), s.campus_id, s.direction, s.home_pin, s.home_label,
  '{5}', '08:30', '09:00', 2, s.starts_on from public.trip_series as s where s.id = pg_temp.s1();
insert into public.trips (id, series_id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select 'a2900000-0000-4000-8000-0000000000f7', s.id, '2027-07-02', s.driver_id, s.campus_id, s.direction, s.home_pin,
  s.home_label, pg_temp.at('2027-07-02 08:30'), pg_temp.at('2027-07-02 09:00'), pg_temp.at('2027-07-02 08:52'),
  pg_temp.at('2027-07-02 09:30'), 2
from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000007';
alter table public.trips disable trigger trips_anchor_update;
update public.trips set departure_at = departure_at - interval '1 hour',
  latest_arrival_at = latest_arrival_at - interval '1 hour', planned_arrival_at = planned_arrival_at - interval '1 hour',
  window_end_at = window_end_at - interval '1 hour'
where id = 'a2900000-0000-4000-8000-0000000000f7';
alter table public.trips enable trigger trips_anchor_update;
select pg_temp.drift('2027-07-02', interval '-1 hour');
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select 'a2900000-0000-4000-8000-0000000000b7', t.id, pg_temp.uid('U-DRV'), t.driver_id, 'confirmed', 'Kaslik',
  t.departure_at, t.window_end_at, pg_temp.at('2027-06-27 12:00'), t.edit_seq
from public.trips as t where t.id = 'a2900000-0000-4000-8000-0000000000f7';
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 2, 'both move');
select is(pg_temp.last_run(), '2 ok', 'and no overlap is named, since none is left');
rollback to savepoint late_seat;

-- job_runs.error holds 1000 characters: a run with many refusals is still recorded, and still moves the rest.
savepoint many;
insert into public.trips (id, series_id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select ('a2900000-0000-4000-8000-0000000010' || lpad(n::text, 2, '0'))::uuid, t.series_id, date '2027-08-01' + n,
  t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, pg_temp.at('2027-08-01 07:30') + make_interval(days => n),
  pg_temp.at('2027-08-01 07:55') + make_interval(days => n), pg_temp.at('2027-08-01 07:52') + make_interval(days => n),
  pg_temp.at('2027-08-01 08:25') + make_interval(days => n), 2
from public.trips as t cross join generate_series(1, 30) as n where t.id = pg_temp.trip('2027-06-28');
update private.series_trip_times as a set local_departure = a.local_departure - interval '1 minute'
from public.trips as t where t.id = a.trip_id and t.occurrence_date >= '2027-08-01';
select pg_temp.drift('2027-07-02', interval '1 hour');
create function tests.refuse_august() returns trigger language plpgsql as $$
begin
  if new.occurrence_date >= '2027-08-01' then
    raise exception using errcode = 'P0001', message = 'planted';
  end if;
  return new;
end;
$$;
create trigger refuse_august before update on public.trips for each row execute function tests.refuse_august();
select lives_ok($$ select private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')) $$, 'thirty refusals do not fail the run');
select is((select r.rows || ' ' || length(r.error) || ' ' || (r.error ~ ': P0001$')
  from private.job_runs as r where r.job = 'dst-reanchor' order by r.id desc limit 1), '1 988 true',
  'the other trip moved, and the error keeps the 22 whole entries that fit');
rollback to savepoint many;

-- 7. Nothing depends on the session's time zone.
savepoint zone;
select pg_temp.drift('2027-07-02', interval '1 hour');
set local timezone = 'Pacific/Kiritimati';
select is(private.job_dst_reanchor(pg_temp.at('2027-06-28 04:45')), 1, 'under a UTC+14 session, the same one');
select is(pg_temp.times('2027-07-02'), '07-02 07:30 | 07-02 07:55 | 07-02 07:52 | 07-02 08:25', 'at the same times');
rollback to savepoint zone;

-- 8. RU-DST (09): a 07:25 series across 25 Oct 2026 and 28 Mar 2027 is already right, so the job moves none.
savepoint rudst;
update public.trip_series set status = 'ended', ended_at = now() where id = pg_temp.s1();
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on)
select 'a2900000-0000-4000-8000-000000000025', s.driver_id, s.campus_id, s.direction, s.home_pin, s.home_label,
  '{1,2,3,4,5}', '07:25', '07:55', 2, '2026-10-01' from public.trip_series as s where s.id = pg_temp.s1();
select private.job_materialise_series(pg_temp.at('2026-10-22 05:00'));
select private.job_materialise_series(pg_temp.at('2027-03-24 05:00'));
select is((select array_agg(to_char(t.departure_at at time zone 'UTC', 'MM-DD HH24:MI') order by t.departure_at)
  from public.trips as t where t.series_id = 'a2900000-0000-4000-8000-000000000025'
    and t.occurrence_date in ('2026-10-23', '2026-10-26', '2027-03-26', '2027-03-29')),
  array['10-23 04:25', '10-26 05:25', '03-26 05:25', '03-29 04:25'], 'RU-DST: the instants on both sides');
select is(private.job_dst_reanchor(pg_temp.at('2026-10-22 01:45')), 0, 'and the job changes none of them');
rollback to savepoint rudst;

-- 9. The schedule (03 §6).
select is((select j.schedule || ' ' || j.command from cron.job as j where j.jobname = 'dst-reanchor'),
  '45 1 * * * select private.job_dst_reanchor(now())', 'dst-reanchor runs at 01:45 UTC every night');

select * from finish();
rollback;
