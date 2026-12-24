-- B33 part 3a (design 03 §4.2 step 8, §4.5 step 8, DL-18; 02 §6.4.5): the person's own seats join the overlap
-- checks of publishing and of asking for a seat. publish_trip refuses a trip whose range [departure − 30 min, planned
-- arrival + 30 min) meets the drive (departure to planned arrival, else its live window end) of a trip on which the
-- driver holds a live seat, as B28 reads the driver's own trips; create_ride_request refuses a request when the caller
-- holds a live seat for the same need (the same direction on the same Beirut date, any campus) or one whose trip
-- meets the requested trip's window. Both name the trip of that seat, the caller's own. The trip
-- checks of B28 and B31 stay as 19-publish-trip and 24-request-rpcs prove them. Fictitious people and public corners
-- only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- The instant of a Beirut wall-clock time p_days from today (03 §1.5).
create function pg_temp.at(p_days int, p_time time) returns timestamptz
language sql stable as $$
  select ((now() at time zone 'Asia/Beirut')::date + p_days + p_time) at time zone 'Asia/Beirut'
$$;

-- A trip of p_driver to (or from) CSM at p_dep, 40 min promised or planned, its window 70 min.
create function pg_temp.trip(p_driver text, p_dep timestamptz, p_direction text default 'to_campus') returns uuid
language sql as $$
  insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
    latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
  values ((p_dep at time zone 'Asia/Beirut')::date, pg_temp.uid(p_driver), (select id from public.campuses where code = 'CSM'),
    p_direction::public.trip_direction, 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', p_dep,
    case when p_direction = 'to_campus' then p_dep + interval '40 minutes' end,
    case when p_direction = 'from_campus' then p_dep + interval '40 minutes' end, p_dep + interval '70 minutes', 3)
  returning id
$$;

-- p_code's seat on p_trip, in p_status.
create function pg_temp.seat(p_code text, p_trip uuid, p_status text default 'confirmed') returns uuid
language sql as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    edit_seq_seen, cancelled_at)
  select t.id, pg_temp.uid(p_code), t.driver_id, p_status::public.booking_status, 'Jounieh highway exit', t.departure_at,
    t.window_end_at, 1, case when p_status like 'cancelled%' then now() end
  from public.trips as t where t.id = p_trip
  returning id
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail}. Always rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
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
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- 'ok', or the error's code, then the trip its detail names when it names one.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', case when jsonb_typeof(p -> 'detail') = 'object' then p #>> '{detail,trip_id}' end) end
$$;

-- U-DRV publishes its Q0 trip from the Kaslik corner to CST in three days at 07:30, promised 08:15 (Q0's drive is
-- 22 min, so the planned arrival is 07:52): the trip check and the seat check both read [07:00, 08:22).
create function pg_temp.pub() returns jsonb
language sql as $$
  select pg_temp.call('U-DRV', format($s$select public.publish_trip(p_direction => 'to_campus', p_campus_id => %L,
    p_pin_lat => 33.9817, p_pin_lng => 35.6267, p_departure_at => %L, p_latest_arrival_at => %L, p_seats => 3::smallint,
    p_route_quote_id => 'a1500000-0000-4000-8000-000000000001')$s$,
    (select id from public.campuses where code = 'CST'), pg_temp.at(3, '07:30'), pg_temp.at(3, '08:15')))
$$;

-- p_code asks for a seat on p_trip from the Jounieh highway exit.
create function pg_temp.ask(p_code text, p_trip uuid) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.create_ride_request(%L, 33.9708, 35.6176, %L)', p_trip,
    'Jounieh highway exit'))
$$;

-- 1. publish_trip (03 §4.2 step 8): the driver's own seats. The fixture trips to a campus have no planned arrival,
-- so their drive ends at their live window end (departure + 70 min); those from a campus plan theirs at + 40 min.
select is(pg_temp.out(pg_temp.pub()), 'ok', 'U-DRV, holding no seat that day, publishes its trip');
create temp table p8 as select pg_temp.trip('U-PIN', pg_temp.at(3, '08:00')) as id;
create temp table s8 as select pg_temp.seat('U-DRV', (select id from p8)) as id;
select is(pg_temp.out(pg_temp.pub()), 'booking_conflict ' || (select id from p8)::text,
  'a seat it holds on U-PIN''s 08:00 trip meets [07:00, 08:22): booking_conflict, naming that trip');
select is(pg_temp.pub() #>> '{detail,clash}', 'seat', 'and saying it is a seat, not a drive');
select is((select (r #>> '{detail,departure_at}')::timestamptz = pg_temp.at(3, '08:00') from (select pg_temp.pub() as r) as x),
  true, 'and its departure');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = (select id from s8);
select is(pg_temp.out(pg_temp.pub()), 'ok', 'a cancelled seat at that time does not clash');
-- Only the caller's own seats count (round 2): another member's live seat on that trip leaves the publish alone.
select pg_temp.seat('U-REQ', (select id from p8));
select is(pg_temp.out(pg_temp.pub()), 'ok', 'U-REQ''s live seat on that trip is not U-DRV''s: no clash');
-- A seat on a trip that is no longer live does not count (round 2).
create temp table px as select pg_temp.trip('U-ACC', pg_temp.at(3, '07:45')) as id;
create temp table sx as select pg_temp.seat('U-DRV', (select id from px)) as id;
update public.trips set status = 'lapsed' where id = (select id from px);
select is(pg_temp.out(pg_temp.pub()), 'ok', 'a seat left on a lapsed 07:45 trip: no clash');
update public.bookings set status = 'cancelled_by_system', cancelled_at = now() where id = (select id from sx);
create temp table p21 as select pg_temp.trip('U-INV', pg_temp.at(3, '08:21')) as id;
create temp table s21 as select pg_temp.seat('U-DRV', (select id from p21)) as id;
select is(pg_temp.out(pg_temp.pub()), 'booking_conflict ' || (select id from p21)::text,
  'a seat on a trip leaving at 08:21, inside the planned arrival + 30 min: booking_conflict');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = (select id from s21);
create temp table p22 as select pg_temp.trip('U-UNR', pg_temp.at(3, '08:22')) as id;
create temp table s22 as select pg_temp.seat('U-DRV', (select id from p22)) as id;
select is(pg_temp.out(pg_temp.pub()), 'ok', 'a seat on a trip leaving at 08:22, where the range ends (half-open): no clash');
create temp table p6 as select pg_temp.trip('U-PAST', pg_temp.at(3, '06:00')) as id;
create temp table s6 as select pg_temp.seat('U-DRV', (select id from p6)) as id;
select is(pg_temp.out(pg_temp.pub()), 'booking_conflict ' || (select id from p6)::text,
  'a seat on a 06:00 trip (its drive to 07:10) meets the 30 min before the 07:30 departure: booking_conflict');
update public.bookings set status = 'boarded' where id = (select id from s6);
select is(pg_temp.out(pg_temp.pub()), 'booking_conflict ' || (select id from p6)::text, 'a boarded seat is held too');
update public.bookings set status = 'cancelled_by_system', cancelled_at = now() where id = (select id from s6);
create temp table p5 as select pg_temp.trip('U-REQ', pg_temp.at(3, '05:50')) as id;
create temp table s5 as select pg_temp.seat('U-DRV', (select id from p5)) as id;
select is(pg_temp.out(pg_temp.pub()), 'ok', 'a seat whose trip''s drive ends at 07:00, where the range starts (half-open): no clash');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = (select id from s5);
-- The trip's live times are read, not the seat's copy (02 §6.4.5): a 05:00 trip (window to 06:10) moved to end at
-- 07:30 meets the range though its seat still holds 05:00 to 06:10.
create temp table p4 as select pg_temp.trip('U-CXL', pg_temp.at(3, '05:00')) as id;
create temp table s4 as select pg_temp.seat('U-DRV', (select id from p4)) as id;
update public.trips set window_end_at = pg_temp.at(3, '07:30') where id = (select id from p4);
select is(pg_temp.out(pg_temp.pub()), 'booking_conflict ' || (select id from p4)::text,
  'a seat whose trip now ends at 07:30 while its copy ends at 06:10: booking_conflict (the live times)');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = (select id from s4);
-- A trip with a planned arrival is read to that arrival, not to its stored window end, which already holds its own
-- 30 min (the reading of B28's review of Wed 9 Dec 2026 for the driver's own trips).
create temp table f30 as select pg_temp.trip('U-PIN', pg_temp.at(3, '06:30'), 'from_campus') as id;
create temp table t30 as select pg_temp.seat('U-DRV', (select id from f30)) as id;
select is(pg_temp.out(pg_temp.pub()), 'booking_conflict ' || (select id from f30)::text,
  'a seat on a trip home at 06:30, planned to arrive at 07:10: booking_conflict');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = (select id from t30);
create temp table f15 as select pg_temp.trip('U-INV', pg_temp.at(3, '06:15'), 'from_campus') as id;
create temp table t15 as select pg_temp.seat('U-DRV', (select id from f15)) as id;
select is(pg_temp.out(pg_temp.pub()), 'ok',
  'a seat on a trip home at 06:15, planned to arrive at 06:55 (its window to 07:25): no clash');

-- 2. create_ride_request (03 §4.5 step 8): the caller's own seats. U-ACC holds B1 on T1, to CST tomorrow 07:30.
create temp table same_need as select pg_temp.trip('U-PIN', pg_temp.at(1, '14:00')) as id;
select is(pg_temp.out(pg_temp.ask('U-ACC', (select id from same_need))), 'booking_conflict a2800000-0000-4000-8000-000000000001',
  'a request to a campus the same day as B1, at another campus and hour: booking_conflict (DL-18), naming T1');
create temp table back_late as select pg_temp.trip('U-PIN', pg_temp.at(1, '16:00'), 'from_campus') as id;
select is(pg_temp.out(pg_temp.ask('U-ACC', (select id from back_late))), 'ok',
  'a request home that afternoon is another need: it is made');
create temp table back_meets as select pg_temp.trip('U-PIN', pg_temp.at(1, '08:00'), 'from_campus') as id;
select is(pg_temp.out(pg_temp.ask('U-ACC', (select id from back_meets))), 'booking_conflict a2800000-0000-4000-8000-000000000001',
  'a request whose trip meets B1''s trip in time, the other way: booking_conflict, naming T1');
select is(pg_temp.out(pg_temp.ask('U-CXL', (select id from same_need))), 'ok',
  'U-CXL''s seat on T1, cancelled, is no need held: its request is made');
select is(pg_temp.out(pg_temp.ask('U-ACC', 'a2800000-0000-4000-8000-000000000002')), 'ok',
  'a request on T2, to CSM in two days, another date: it is made');
-- The need's date is Beirut's, not UTC's: 00:10 the day after T1 is still T1's date in UTC.
create temp table after_midnight as select pg_temp.trip('U-UNR', pg_temp.at(2, '00:10')) as id;
select is(pg_temp.out(pg_temp.ask('U-ACC', (select id from after_midnight))), 'ok',
  'a request to a campus at 00:10 the next Beirut day is another need: it is made');
-- The window check is half-open: a trip home leaving exactly when T1's window ends does not meet it.
create temp table at_end as select pg_temp.trip('U-INV',
  (select window_end_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), 'from_campus') as id;
select is(pg_temp.out(pg_temp.ask('U-ACC', (select id from at_end))), 'ok',
  'a request home on a trip leaving where T1''s window ends (half-open): it is made');
update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.ask('U-ACC', (select id from same_need))), 'booking_conflict a2800000-0000-4000-8000-000000000001',
  'a boarded seat is held too');

select * from finish();
rollback;
