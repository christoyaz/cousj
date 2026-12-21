-- B33 follow-up to part 1b (design 02 §7.1, §6.3.4; 03 §3.7 "Removing a stop"; 08 V-4, V-9, DM-7): the line a passenger
-- is given, and the stop rows they read, once a rider hidden from them has left the car. A cancelled seat's stop is
-- removed and the route left 'stale' until the recompute (private.release_booking), so the stored line still runs
-- through that rider's exact pickup and the legs after it still start from it. get_trip's passenger route and
-- private.rls_trip_stops_shown both ignored removed stops, so across a block (or a suspended, banned or deleting
-- rider) the old line and legs reached the passenger. Both now count a removed stop while the route is stale. A rider
-- the passenger may see, or a recomputed route, changes nothing. Fictitious people and public corners only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(14);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs get_trip as a persona: {"ok": result} or {state, message, detail}. The call is rolled back.
create function pg_temp.trip(p_code text, p_trip text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute format('select public.get_trip(%s)', p_trip) into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  return v;
end;
$$;

create function pg_temp.t1(p_code text) returns jsonb
language sql as $$
  select pg_temp.trip(p_code, '''a2800000-0000-4000-8000-000000000001''')
$$;


create function pg_temp.n(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = v;
  exception when sqlstate 'P0099' then
    get stacked diagnostics v = message_text;
  end;
  return v;
end;
$$;

-- T1 with U-PIN as a second rider (20-trip-read-passenger's shape) and a route line through both pickups.
update public.trip_stops set seq = 3 where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e1', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed',
  'Jounieh highway exit', t.departure_at, t.window_end_at, t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s, status)
select b.trip_id, 2, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6176 33.9708)'::geography, b.pickup_label,
  t.departure_at + interval '15 minutes', t.departure_at + interval '15 minutes', 2000, 240, 'pending'
from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = 'a3300000-0000-4000-8000-0000000000e1';
update public.bookings as b set pickup_stop_id = s.id from public.trip_stops as s
where s.booking_id = b.id and b.id = 'a3300000-0000-4000-8000-0000000000e1';
update public.trips set seats_booked = 2,
  route_line = st_makeline(array[st_setsrid(st_makepoint(35.6267, 33.9817), 4326),
    st_setsrid(st_makepoint(35.6106, 33.9532), 4326), st_setsrid(st_makepoint(35.6176, 33.9708), 4326),
    (select c.location::geometry from public.campuses as c where c.code = 'CST')])::geography
where id = 'a2800000-0000-4000-8000-000000000001';

-- 1. Nothing hidden, nothing removed: the line and the stops, as before.
select ok((pg_temp.t1('U-ACC') #>> '{ok,route}') is not null, 'both riders shown: the route is given');
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '4',
  'and U-ACC reads four live stops from the table');

-- 2. U-ACC blocks U-PIN, who then cancels: the stop is removed and the route is stale (03 §3.7); the old line still
-- runs through U-PIN's pickup, so a passenger who may not see U-PIN is given neither line nor rows.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-PIN'));
select private.release_booking('a3300000-0000-4000-8000-0000000000e1');
select is((select route_status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'stale',
  'the cancelled seat leaves the route stale (the fixture of the rest)');
select is((pg_temp.t1('U-ACC') #> '{ok,route}'), 'null'::jsonb,
  'stale line, hidden rider removed: no route (it runs through their exact pickup)');
select is((select jsonb_array_length(pg_temp.t1('U-ACC') #> '{ok,stops}')), 3, 'and get_trip still lists the three live stops');
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'stale line, hidden rider removed: no stop row, whose legs start from their pickup');
select is(pg_temp.n('U-DRV', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '5',
  'the driver still reads every stop');

-- 3. The same removal for a rider U-ACC may see (the block lifted): the line and the rows stay, as for any cancelled co-rider.
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC') and blocked_id = pg_temp.uid('U-PIN');
select ok((pg_temp.t1('U-ACC') #>> '{ok,route}') is not null, 'a visible rider who left: the route is given');
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '3',
  'and U-ACC reads the three live stops');

-- 4. The recompute replaces the line: with the route ready again nothing is held back, hidden rider or not.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-PIN'));
update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000001';
select ok((pg_temp.t1('U-ACC') #>> '{ok,route}') is not null and
  pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$) = '3',
  'route ready again (recomputed without the removed stop): the line and the three rows are given');

-- 5. An interrupted trip (report_arrival's interrupt path) cancels the trip first and releases the seats after, so
-- the route stays 'ready' although the stored line was never recomputed without the removed stop: the status says
-- nothing about the line, so a removed stop of a rider the passenger may not see holds the line and the rows back on
-- a trip that is no longer running, whatever the route's status.
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is((select route_status::text from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'ready',
  'a cancelled trip with its route still ready (the interrupt path)');
select is((pg_temp.t1('U-ACC') #> '{ok,route}'), 'null'::jsonb,
  'cancelled trip, hidden rider removed: no route, whatever the route status');
select is(pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$), '0',
  'cancelled trip, hidden rider removed: no stop row');
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC') and blocked_id = pg_temp.uid('U-PIN');
select ok((pg_temp.t1('U-ACC') #>> '{ok,route}') is not null and
  pg_temp.n('U-ACC', $q$select count(*)::text from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'$q$) = '3',
  'cancelled trip, a rider the passenger may see: the line and the three rows are given');

select * from finish();
rollback;
