-- PT-VIS-05 (design 08 §25.4; BR-05.1, AC-01, AC-03): past trips are invisible. A departed scheduled trip and a
-- completed one never appear in search_trips, a non-participant reads none of their trips or trip_stops rows, and
-- get_trip answers not_found. No check passes on an empty set: a future trip is found by
-- the same search, the driver reads the past trips, and the departed trip appears once its departure is ahead.
-- Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(16);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- A statement's result as a persona, or its error's message; the role is put back afterwards.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    v := jsonb_build_object('error', sqlerrm);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- A scheduled or completed trip to CST along the Kaslik → CST line, departing p_dep_min minutes from now with a
-- 45-minute promise, and its two stops.
create function pg_temp.mk(p_id uuid, p_driver text, p_dep_min int, p_status text) returns void
language sql as $$
  insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
    latest_arrival_at, planned_arrival_at, window_end_at, seats_total, status, route_line, route_duration_s,
    route_version)
  select p_id, (d.at at time zone 'Asia/Beirut')::date, pg_temp.uid(p_driver), c.id, 'to_campus',
    'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', d.at, d.at + interval '45 minutes', d.at + interval '22 minutes',
    d.at + interval '75 minutes', 3, p_status::public.trip_status,
    st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326), c.location::geometry)::geography, 1320, 1
  from public.campuses as c
  cross join (select now() + make_interval(mins => p_dep_min) as at) as d
  where c.code = 'CST';
  insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
  select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
  from public.trips as t where t.id = p_id
  union all
  select t.id, 1, 'destination', null, c.location, c.short_name, t.planned_arrival_at
  from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = p_id;
$$;

-- The ids a non-participant's search returns for an arrival 45 minutes from now, from a pin on the line.
create function pg_temp.found() returns setof text
language sql as $$
  select x ->> 'trip_id'
  from jsonb_array_elements(pg_temp.call('U-UNR', format(
    'select public.search_trips(''to_campus'', %L::uuid, 33.92353, 35.59512, %L::date, %L::time, null)',
    (select c.id from public.campuses as c where c.code = 'CST'),
    ((now() + interval '45 minutes') at time zone 'Asia/Beirut')::date,
    ((now() + interval '45 minutes') at time zone 'Asia/Beirut')::time))) as r (x)
$$;

-- The whole day is searchable whatever hour the test runs at (rolled back).
update public.app_settings set value = '{"start": "00:00", "end": "23:59"}' where key = 'trip.local_time_window';

-- Departed 5 minutes ago and still "scheduled"; completed, departed 30 minutes ago; the control, in 30 minutes.
select pg_temp.mk('c5000000-0000-4000-8000-000000000001', 'U-ACC', -5, 'scheduled');
select pg_temp.mk('c5000000-0000-4000-8000-000000000002', 'U-INV', -30, 'completed');
select pg_temp.mk('c5000000-0000-4000-8000-000000000003', 'U-PIN', 30, 'scheduled');

-- Search.
select ok('c5000000-0000-4000-8000-000000000003' in (select pg_temp.found()),
  'control: the future trip is found by this search');
select ok('c5000000-0000-4000-8000-000000000001' not in (select pg_temp.found()),
  'a departed scheduled trip is not found');
select ok('c5000000-0000-4000-8000-000000000002' not in (select pg_temp.found()), 'a completed trip is not found');

-- Direct reads and get_trip, for a member with no part in them.
select is(pg_temp.call('U-UNR', $q$select to_jsonb(count(*)) from public.trips
    where id in ('c5000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000002')$q$),
  to_jsonb(0), 'a non-participant reads no past trips row');
select is(pg_temp.call('U-UNR', $q$select to_jsonb(count(*)) from public.trip_stops
    where trip_id in ('c5000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000002')$q$),
  to_jsonb(0), 'a non-participant reads no past trip_stops row');
select is(pg_temp.call('U-UNR', $q$select public.get_trip('c5000000-0000-4000-8000-000000000001')$q$) ->> 'error',
  'not_found', 'get_trip on the departed trip: not_found');
select is(pg_temp.call('U-UNR', $q$select public.get_trip('c5000000-0000-4000-8000-000000000002')$q$) ->> 'error',
  'not_found', 'get_trip on the completed trip: not_found');

-- Controls: the rows are there, and their drivers read them.
select is(pg_temp.call('U-ACC', $q$select to_jsonb(count(*)) from public.trips
    where id = 'c5000000-0000-4000-8000-000000000001'$q$), to_jsonb(1), 'control: the driver reads the departed trip');
select is(pg_temp.call('U-INV', $q$select to_jsonb(count(*)) from public.trips
    where id = 'c5000000-0000-4000-8000-000000000002'$q$), to_jsonb(1), 'control: the driver reads the completed trip');
select is(pg_temp.call('U-ACC', $q$select to_jsonb(count(*)) from public.trip_stops
    where trip_id = 'c5000000-0000-4000-8000-000000000001'$q$), to_jsonb(2), 'control: and its two stops');
select is(pg_temp.call('U-INV', $q$select to_jsonb(count(*)) from public.trip_stops
    where trip_id = 'c5000000-0000-4000-8000-000000000002'$q$), to_jsonb(2), 'control: and its two stops');
select is(pg_temp.call('U-ACC', $q$select public.get_trip('c5000000-0000-4000-8000-000000000001')$q$) ->> 'id',
  'c5000000-0000-4000-8000-000000000001', 'control: get_trip answers the departed trip''s driver');
select is(pg_temp.call('U-INV', $q$select public.get_trip('c5000000-0000-4000-8000-000000000002')$q$) ->> 'id',
  'c5000000-0000-4000-8000-000000000002', 'control: get_trip answers the completed trip''s driver');

-- A search for a time already gone is refused outright.
select is(pg_temp.call('U-UNR', format(
    'select public.search_trips(''to_campus'', %L::uuid, 33.92353, 35.59512, %L::date, %L::time, null)',
    (select c.id from public.campuses as c where c.code = 'CST'),
    ((now() - interval '10 minutes') at time zone 'Asia/Beirut')::date,
    ((now() - interval '10 minutes') at time zone 'Asia/Beirut')::time)) ->> 'error',
  'horizon_exceeded', 'a search for a past time is refused');

-- What hid each one. The departed trip is found once its departure is ahead: the departure time alone hid it. A
-- completed trip cannot go back to scheduled, so a second one, completed with its departure ahead, shows that the
-- state alone hides it too.
update public.trips set departure_at = now() + interval '30 minutes', latest_arrival_at = now() + interval '75 minutes',
  window_end_at = now() + interval '105 minutes'
where id = 'c5000000-0000-4000-8000-000000000001';
select pg_temp.mk('c5000000-0000-4000-8000-000000000004', 'U-PAST', 30, 'completed');
select ok('c5000000-0000-4000-8000-000000000001' in (select pg_temp.found()),
  'the same departed trip, its departure ahead, is found');
select ok('c5000000-0000-4000-8000-000000000004' not in (select pg_temp.found()),
  'a completed trip is not found even with its departure ahead');

select * from finish();
rollback;
