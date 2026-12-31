-- B31/B33, get_trip for a booked passenger (design 02 §7.1, §5.3; 03 DL-9; 05 M26; 08 V-4, DM-7): the trip card,
-- the route, every stop at its exact point with its rider's name and mark, the co-riders, and the caller's own
-- seat with its pickup's planned and promised times. A cancelled seat, a block with the driver or another trip:
-- not_found, as every other refusal. Who may call get_trip is the generated matrix; this file proves the rules.
-- Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(36);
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

-- 1. U-ACC holds B1, a confirmed seat on T1 (the fixtures): the passenger's page.
create temp table p1 as select (pg_temp.t1('U-ACC') -> 'ok') as v;
select is((select v ->> 'relation' from p1), 'passenger', 'U-ACC, booked on T1, reads it as a passenger (02 §7.1)');
select is((select array_agg(k order by k) from p1, jsonb_object_keys(v) as k),
  array['arrived_at', 'boarding_at', 'campus', 'co_riders', 'departure_at', 'direction', 'driver', 'driver_started_at',
    'edit_seq', 'id',
    'is_full', 'latest_arrival_at', 'my_booking', 'notes', 'relation', 'route', 'route_version', 'seats_left',
    'series_weekdays', 'started_at', 'status', 'stops'],
  'the passenger''s keys and nothing more: the trip-day clock marks (B38) and driver_started_at (B38a), no request, ends, request count, route status, badge, e-mail or faculty');
select is((select row(v ->> 'id', v ->> 'status', v ->> 'direction', v #>> '{campus,short_name}', v ->> 'seats_left',
    v ->> 'edit_seq', v ->> 'route_version', v ->> 'is_full')::text from p1),
  '(a2800000-0000-4000-8000-000000000001,scheduled,to_campus,"CST Mar Roukoz",2,1,2,false)',
  'the trip''s state, campus, seats left and versions');
select is((select (v ->> 'departure_at')::timestamptz = t.departure_at
    and (v ->> 'latest_arrival_at')::timestamptz = t.latest_arrival_at
  from p1, public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), true, 'the departure and the promise');
select is((select v -> 'driver' from p1),
  jsonb_build_object('id', pg_temp.uid('U-DRV'), 'first_name', 'Karim', 'last_name', 'Haddad', 'verified', false, 'has_photo', false),
  'the driver: the full name and the verified boolean only (S0-34, S0-35)');
select is((select v ->> 'route' from p1),
  (select st_asencodedpolyline(t.route_line::geometry, 5) from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'the route line, whose every stop the passenger sees exactly (08 V-4)');

-- 2. Every live stop, exact, with its rider's name on a pickup or drop-off (08 V-4, 05 M26 P3).
select is((select jsonb_array_length(v -> 'stops') from p1), 3,
  'three live stops: the start, B1''s pickup, the campus (U-CXL''s removed pickup is left out)');
select is((select (v #> '{stops,0}') - 'eta_at'::text from p1),
  '{"seq": 0, "kind": "origin", "label": "Kaslik", "point": {"lat": 33.9817, "lng": 35.6267}, "status": "pending", "promised_at": null, "rider": null}'::jsonb,
  'the driver''s start at its exact point, with no rider');
select is((select row(v #>> '{stops,1,kind}', v #>> '{stops,1,label}', v #>> '{stops,1,point,lat}', v #>> '{stops,1,point,lng}')::text from p1),
  '(pickup,"Zouk Mosbeh roundabout",33.9532,35.6106)', 'B1''s pickup at its exact point');
select is((select v #> '{stops,1,rider}' from p1),
  jsonb_build_object('id', pg_temp.uid('U-ACC'), 'first_name', 'Maya', 'last_name', 'Khoury', 'verified', false, 'has_photo', false),
  'its rider: the full name and the mark (02 §7.1, S0-35)');
select is((select v #> '{stops,2,rider}' from p1), 'null'::jsonb, 'the campus has no rider');
select ok((select bool_and((e ->> 'eta_at')::timestamptz is not distinct from s.planned_eta_at
    and (e ->> 'promised_at')::timestamptz is not distinct from s.promised_at)
  from p1, jsonb_array_elements(v -> 'stops') as e
  join public.trip_stops as s on s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.seq = (e ->> 'seq')::int
    and s.status <> 'removed'), 'each stop''s eta_at and promised_at are the stored ones');

-- 3. The caller's own seat (05 M26 my_booking; 02 §7.1: the pickup stop's planned and promised times).
select is((select (v -> 'my_booking') - array['at_pickup_at', 'boarded_at', 'driver_report_opens_at'] from p1),
  (select jsonb_build_object('id', b.id, 'status', 'confirmed', 'pickup_label', 'Zouk Mosbeh roundabout',
     'planned_eta_at', s.planned_eta_at, 'promised_at', s.promised_at, 'changed', false)
   from public.bookings as b join public.trip_stops as s on s.id = b.pickup_stop_id
   where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'my_booking: the seat, its pickup label and the pickup''s planned and promised times');
select is((select v -> 'co_riders' from p1), '[]'::jsonb, 'alone in the car: no co-rider');
update public.trips set edit_seq = edit_seq + 1 where id = 'a2800000-0000-4000-8000-000000000001';
select is((pg_temp.t1('U-ACC') #>> '{ok,my_booking,changed}'), 'true',
  'a driver''s edit not yet acknowledged: changed (as list_my_trips)');
update public.trips set edit_seq = edit_seq - 1 where id = 'a2800000-0000-4000-8000-000000000001';
update public.profiles set verified_at = now() - interval '3 days' where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is((select row(r #>> '{ok,driver,verified}', r #>> '{ok,stops,1,rider,verified}')::text
    from (select pg_temp.t1('U-ACC') as r) as x), '(true,true)', 'the marks once earned');
update public.profiles set verified_at = null where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));

-- 4. A second rider, U-PIN, picked up at the Jounieh highway exit before the campus: each sees the other.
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
update public.trips set seats_booked = 2 where id = 'a2800000-0000-4000-8000-000000000001';
select is((pg_temp.t1('U-ACC') #> '{ok,co_riders}'),
  jsonb_build_array(jsonb_build_object('id', pg_temp.uid('U-PIN'), 'first_name', 'Nour', 'last_name', 'Salameh', 'verified', false, 'has_photo', false)),
  'U-ACC''s co-rider: U-PIN''s full name and mark');
select is((select row(r #>> '{ok,stops,2,label}', r #>> '{ok,stops,2,point,lat}', r #>> '{ok,stops,2,rider,first_name}')::text
    from (select pg_temp.t1('U-ACC') as r) as x), '("Jounieh highway exit",33.9708,Nour)',
  'and U-PIN''s pickup, exact, with the name (08 V-4: after acceptance, every stop with names)');
select is((select row(r #>> '{ok,relation}', r #>> '{ok,co_riders,0,first_name}', r #>> '{ok,stops,1,rider,first_name}',
    r #>> '{ok,my_booking,id}')::text from (select pg_temp.t1('U-PIN') as r) as x),
  '(passenger,Maya,Maya,a3300000-0000-4000-8000-0000000000e1)', 'U-PIN, the other way: Maya as co-rider and on her stop');

-- 5. DM-7: a co-rider shown as a person only where private.person shows one. A block between the two (DL-9 cancels
-- their future seats; this is the past or the instant before), or a suspended co-rider: no name, no stop.
-- The route runs through every live stop (review round 1): bent here through U-PIN's exact pickup, so it is given
-- only while every rider is shown.
update public.trips set route_line = st_makeline(array[st_setsrid(st_makepoint(35.6267, 33.9817), 4326),
    st_setsrid(st_makepoint(35.6106, 33.9532), 4326), st_setsrid(st_makepoint(35.6176, 33.9708), 4326),
    (select c.location::geometry from public.campuses as c where c.code = 'CST')])::geography
where id = 'a2800000-0000-4000-8000-000000000001';
select is((pg_temp.t1('U-ACC') #>> '{ok,route}'),
  (select st_asencodedpolyline(t.route_line::geometry, 5) from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'every rider shown: the route through both pickups');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-PIN'));
select is((select row(r #> '{ok,co_riders}', jsonb_array_length(r #> '{ok,stops}'),
    jsonb_path_exists(r -> 'ok', '$.stops[*] ? (@.label == "Jounieh highway exit")'))::text
    from (select pg_temp.t1('U-ACC') as r) as x), '([],3,f)', 'T-BLK-02: across a block: no co-rider and no stop of theirs');
select is((pg_temp.t1('U-ACC') #> '{ok,route}'), 'null'::jsonb,
  'T-BLK-02: and no route, which would trace their exact pickup (DM-7; review round 1)');
select is((select row(r #> '{ok,co_riders}', jsonb_array_length(r #> '{ok,stops}'), r #> '{ok,route}')::text
    from (select pg_temp.t1('U-PIN') as r) as x), '([],3,null)', 'T-BLK-02: either way');
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC') and blocked_id = pg_temp.uid('U-PIN');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-PIN');
select is((select row(r #> '{ok,co_riders}', jsonb_array_length(r #> '{ok,stops}'), r #> '{ok,route}')::text
    from (select pg_temp.t1('U-ACC') as r) as x), '([],3,null)', 'a suspended co-rider: no name, no stop, no route');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-PIN');
select ok((pg_temp.t1('U-ACC') #>> '{ok,route}') is not null, 'the route again once both are shown');
-- A suspended driver: hidden as every member read hides them, the page still served (as the requester's).
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is((select row(r #>> '{ok,relation}', r #> '{ok,driver}')::text from (select pg_temp.t1('U-ACC') as r) as x),
  '(passenger,null)', 'a suspended driver: driver null');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');

-- 6. Past seats keep the page (02 §5.3's statuses); a cancelled one does not (no relation in 02 §7.1). Each status
-- is set inside a savepoint, since check_transition allows no way back.
savepoint s6;
update public.bookings set status = 'completed' where id = 'a3300000-0000-4000-8000-000000000001';
select is((select row(r #>> '{ok,relation}', r #>> '{ok,my_booking,status}', r #>> '{ok,my_booking,changed}')::text
    from (select pg_temp.t1('U-ACC') as r) as x), '(passenger,completed,false)', 'a completed seat keeps the page');
rollback to savepoint s6;
update public.bookings set status = 'no_show' where id = 'a3300000-0000-4000-8000-000000000001';
select is((pg_temp.t1('U-ACC') #>> '{ok,relation}'), 'passenger', 'so does a no-show');
rollback to savepoint s6;
update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001';
select is((pg_temp.t1('U-ACC') #>> '{ok,my_booking,status}'), 'boarded', 'a boarded seat');
rollback to savepoint s6;
update public.bookings set status = 'driver_no_show' where id = 'a3300000-0000-4000-8000-000000000001';
select is((pg_temp.t1('U-ACC') #>> '{ok,my_booking,status}'), 'driver_no_show', 'a driver no-show');
rollback to savepoint s6;
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where id = 'a3300000-0000-4000-8000-000000000001';
select is((pg_temp.t1('U-ACC') ->> 'message'), 'not_found', 'a seat cancelled a minute ago: not_found');
rollback to savepoint s6;
select is((pg_temp.t1('U-CXL') ->> 'message'), 'not_found', 'U-CXL, cancelled an hour ago: not_found');

-- 7. A block between the passenger and the driver: the same not_found as everyone else (as the requester's, DM-7).
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is((select row(r ->> 'state', r ->> 'message', r #>> '{detail,field}')::text from (select pg_temp.t1('U-ACC') as r) as x),
  '(PT404,not_found,trip_id)', 'a passenger who blocked the driver: not_found naming the field only');
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is((pg_temp.t1('U-ACC') ->> 'message'), 'not_found', 'blocked by the driver: the same');
delete from public.blocks where blocked_id = pg_temp.uid('U-ACC');

-- 8. A seat links one trip only; the driver's page is unchanged.
select is((pg_temp.trip('U-ACC', '''a2800000-0000-4000-8000-000000000002''') ->> 'message'), 'not_found',
  'U-ACC on T2, where she holds no seat: not_found');
select is((pg_temp.t1('U-DRV') #>> '{ok,relation}'), 'driver', 'the driver still reads the driver''s page');

select * from finish();
rollback;
