-- B30/B36 (design 03 §3.7 "Removing a stop", 04 §2.2 E5-E7, §3.3.4): a cancelled or blocked seat leaves the trip in
-- search with its free seat. Until the route is made again (route_status 'stale') the stored line still runs through
-- the removed rider's pickup, so search uses the straight line between the trip's two ends, and its length, instead: nothing it returns or filters on depends on the old line. Proved against a twin trip that never had a
-- rider. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(15);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

create function pg_temp.cid() returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = 'CST'
$$;

-- Runs a statement as a persona: {"ok": result} or {state, message}; kept when p_keep.
create function pg_temp.call(p_code text, p_sql text, p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := jsonb_build_object('ok', v);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_message = message_text;
      v := jsonb_build_object('message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The row of trip p_trip in U-ACC's search around 08:00 in four days, from a pin (default: halfway along the straight
-- line from the start to the campus); null when the trip is not found.
create function pg_temp.row(p_trip uuid, p_lat float8 default 33.92353, p_lng float8 default 35.59512) returns jsonb
language sql as $$
  select r.x from jsonb_array_elements(pg_temp.call('U-ACC', format(
    'select public.search_trips(''to_campus'', %L, %s, %s, %L, ''08:00'')', pg_temp.cid(), p_lat, p_lng,
    (now() at time zone 'Asia/Beirut')::date + 4)) -> 'ok') as r (x)
  where r.x ->> 'trip_id' = p_trip::text
$$;

-- Two trips alike in all but the rider: trip 1 (U-DRV) has had U-REQ's seat, its line runs through a pickup 4 km
-- east of the straight line and its drive is longer for it; trip 2 (U-UNR) never had a rider.
create function pg_temp.pickup() returns geography
language sql immutable as $$
  select 'SRID=4326;POINT(35.6400 33.9300)'::geography
$$;
create temp table ends as
  select 'SRID=4326;POINT(35.6267 33.9817)'::geography as home, c.location as campus from public.campuses as c
  where c.code = 'CST';
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, route_line, route_distance_m,
  route_duration_s, base_distance_m, base_duration_s, route_version)
select v.id::uuid, (now() at time zone 'Asia/Beirut')::date + 4, pg_temp.uid(v.driver), pg_temp.cid(), 'to_campus',
  e.home, 'Kaslik', d.dep, d.dep + interval '40 minutes', d.dep + interval '22 minutes', d.dep + interval '70 minutes',
  3, v.booked,
  case when v.booked > 0 then st_makeline(array[e.home::geometry, pg_temp.pickup()::geometry, e.campus::geometry])
    else st_makeline(e.home::geometry, e.campus::geometry) end::geography,
  case when v.booked > 0 then 29000 else 20300 end, case when v.booked > 0 then 2100 else 1320 end, 20300,
  case when v.booked > 0 then 4000 else 1320 end, 1
from (values ('d8800000-0000-4000-8000-000000000001', 'U-DRV', 1),
             ('d8800000-0000-4000-8000-000000000002', 'U-UNR', 0)) as v (id, driver, booked),
  ends as e,
  (select (((now() at time zone 'Asia/Beirut')::date + 4) + time '07:20') at time zone 'Asia/Beirut' as dep) as d;
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.id::text like 'd8800000-%'
union all
select t.id, 2, 'destination', null, e.campus, 'CST', t.planned_arrival_at
from public.trips as t, ends as e where t.id::text like 'd8800000-%';
insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, pickup_offset_s, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select 'd8800000-0000-4000-8000-0000000000b1', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'Fixture corner', 660,
  t.departure_at, t.window_end_at, now() - interval '1 day', t.edit_seq, 660, private.rules_snapshot()
from public.trips as t where t.id = 'd8800000-0000-4000-8000-000000000001';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
select 'd8800000-0000-4000-8000-000000000001', 1, 'pickup', pg_temp.uid('U-REQ'), pg_temp.pickup(), 'Fixture corner',
  'd8800000-0000-4000-8000-0000000000b1';

select isnt(pg_temp.row('d8800000-0000-4000-8000-000000000001'), null, 'before: the trip with one seat taken is found');
select is(pg_temp.call('U-REQ',
    $$select public.cancel_booking('d8800000-0000-4000-8000-0000000000b1')$$, true) ? 'ok', true,
  'the passenger cancels the seat');

create temp table after as select pg_temp.row('d8800000-0000-4000-8000-000000000001') as v,
  pg_temp.row('d8800000-0000-4000-8000-000000000002') as twin;
select isnt((select v from after), null, 'after: the trip is still found');
select is((select (v ->> 'seats_left')::int from after), 3, 'with its free seat');
select is((select v -> 'route_parts' from after), (select twin -> 'route_parts' from after),
  'its line is the one of the trip that never had a rider, not the old one');
select is((select jsonb_build_array(v -> 'est_detour_s', v -> 'route_fraction') from after),
  (select jsonb_build_array(twin -> 'est_detour_s', twin -> 'route_fraction') from after),
  'the detour and the fraction come from that line');
-- The stored drive times are not used: route_duration_s includes the removed stop, and base_duration_s (4000 here)
-- is not rewritten by a pin edit, so it may be another pin's drive. The time comes from the line itself.
select cmp_ok((select abs(extract(epoch from (v ->> 'est_pickup_eta_at')::timestamptz - (v ->> 'departure_at')::timestamptz)
    - (v ->> 'route_fraction')::numeric * round(st_length(st_makeline(e.home::geometry, e.campus::geometry)::geography)::numeric
      * 1.4 / 8.33)) from after, ends as e), '<=', 2::numeric,
  'the pickup estimate comes from that line''s length, at the detour''s own speed');
select is((select v -> 'stops' from after), (select twin -> 'stops' from after),
  'the two ends only: no trace of the removed stop');
select is(pg_temp.row('d8800000-0000-4000-8000-000000000001', 33.9300, 35.6400), null,
  'a pin at the removed pickup, off the straight line, finds nothing: the old line is not the filter either');
select isnt(pg_temp.row('d8800000-0000-4000-8000-000000000001', 33.9300, 35.5900), null,
  'a pin near the straight line and more than 3 km from the old one finds it: the old line filters nothing out');

-- A tight promise: the length-based time (about 40 minutes) is longer than the 23 the driver promised.
update public.trips set latest_arrival_at = departure_at + interval '23 minutes'
where id = 'd8800000-0000-4000-8000-000000000001';
create temp table tight as select pg_temp.row('d8800000-0000-4000-8000-000000000001',
  st_y(p.pin), st_x(p.pin)) as v
  from (select st_lineinterpolatepoint(st_makeline(e.home::geometry, e.campus::geometry), 0.8) as pin from ends as e) as p;
select cmp_ok((select (v ->> 'est_pickup_eta_at')::timestamptz from tight), '<=',
  (select (v ->> 'latest_arrival_at')::timestamptz from tight),
  'the pickup estimate is never after the promised arrival');
update public.trips set latest_arrival_at = departure_at + interval '40 minutes'
where id = 'd8800000-0000-4000-8000-000000000001';

-- A block removes the seat the same way (03 DL-9): trip 3 (U-PAST), as trip 1 was before U-REQ cancelled.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, route_line, route_distance_m,
  route_duration_s, base_distance_m, base_duration_s, route_version)
select 'd8800000-0000-4000-8000-000000000003', t.occurrence_date, pg_temp.uid('U-PAST'), t.campus_id, t.direction,
  t.home_pin, t.home_label, t.departure_at, t.latest_arrival_at, t.planned_arrival_at, t.window_end_at, 3, 1,
  st_makeline(array[t.home_pin::geometry, pg_temp.pickup()::geometry, e.campus::geometry])::geography, 29000, 2100,
  20300, 1320, 1
from public.trips as t, ends as e where t.id = 'd8800000-0000-4000-8000-000000000001';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select 'd8800000-0000-4000-8000-000000000003', s.seq, s.kind,
  case when s.kind = 'origin' then pg_temp.uid('U-PAST') end, s.point, s.label, s.planned_eta_at
from public.trip_stops as s
where s.trip_id = 'd8800000-0000-4000-8000-000000000001' and s.kind in ('origin', 'destination');
insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, pickup_offset_s, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select 'd8800000-0000-4000-8000-0000000000b3', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'Fixture corner', 660,
  t.departure_at, t.window_end_at, now() - interval '1 day', t.edit_seq, 660, private.rules_snapshot()
from public.trips as t where t.id = 'd8800000-0000-4000-8000-000000000003';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, booking_id)
select 'd8800000-0000-4000-8000-000000000003', 1, 'pickup', pg_temp.uid('U-REQ'), pg_temp.pickup(), 'Fixture corner',
  'd8800000-0000-4000-8000-0000000000b3';
select is(pg_temp.call('U-REQ', format('select public.block_user(%L)', pg_temp.uid('U-PAST')), true) ? 'ok', true,
  'a passenger blocks their driver');
select is(pg_temp.row('d8800000-0000-4000-8000-000000000003') -> 'route_parts',
  (select twin -> 'route_parts' from after), 'another member still finds that trip, with no trace of the old line');

-- Once the route is made again (an accept or an edit writes a new line and clears 'stale'), the stored line is used,
-- and the removed stop's row no longer matters.
update public.trips set route_status = 'ready', route_duration_s = 1500,
  route_line = st_makeline(array[home_pin::geometry, 'SRID=4326;POINT(35.6000 33.9300)'::geometry,
    (select campus::geometry from ends)])::geography
where id = 'd8800000-0000-4000-8000-000000000001';
create temp table remade as select pg_temp.row('d8800000-0000-4000-8000-000000000001') as v;
select isnt((select v from remade), null, 'a re-made route: the trip is found');
select isnt((select v -> 'route_parts' from remade), (select twin -> 'route_parts' from after),
  'with its own stored line');

select * from finish();
rollback;
