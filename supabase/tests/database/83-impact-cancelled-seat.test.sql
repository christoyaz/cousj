-- B72 part 2b (design 02 §6.11.7): a seat cancelled later still counts as knowing its trip. Its holder read every stop's leg
-- distance while the seat was confirmed, so it can still take that trip's rides off USJ's Impact totals. Played with real
-- calls: the reader reads the stops through RLS, cancels with cancel_booking, the rides are frozen by freeze_impact.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- T1 once more, as trip p_no, driven by p_driver (nobody the personas know unless given).
create function pg_temp.trip(p_no integer, p_driver uuid default null) returns uuid
language plpgsql as $$
declare
  v_id constant uuid := ('a2800000-0000-4000-8000-0000000007' || lpad(p_no::text, 2, '0'))::uuid;
begin
  set local session_replication_role = replica;
  -- every column but the generated ones
  execute (select pg_catalog.format('insert into public.trips (%1$s) select %1$s from (select (jsonb_populate_record(t, $1)).* '
      'from public.trips as t where t.id = ''a2800000-0000-4000-8000-000000000001'') as x', string_agg(quote_ident(a.attname), ', '))
    from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.trips'::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '')
  using jsonb_build_object('id', v_id, 'series_id', null, 'driver_id', coalesce(p_driver, md5('driver ' || p_no)::uuid));
  set local session_replication_role = origin;
  return v_id;
end;
$$;
create temp table b1 as select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001';
-- A seat of p_passenger on p_trip in p_status, with no record.
create function pg_temp.seat(p_passenger text, p_no integer, p_trip uuid, p_status text) returns uuid
language plpgsql as $$
declare
  v_id constant uuid := ('a3300000-0000-4000-8000-0000000007' || lpad(p_no::text, 2, '0'))::uuid;
begin
  set local session_replication_role = replica;
  insert into public.bookings
  select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object('id', v_id, 'trip_id', p_trip,
    'ride_request_id', null, 'status', p_status, 'pickup_stop_id', null, 'passenger_id', pg_temp.uid(p_passenger),
    'status_before_dispute', case when p_status = 'disputed' then 'completed' end,
    'cancelled_at', case when p_status like 'cancelled%' then '2026-11-08T10:00:00Z' end))).*
  from b1 as b;
  set local session_replication_role = origin;
  return v_id;
end;
$$;
update public.app_settings set value = 'true' where key = 'features.pricing';
set local session_replication_role = replica;
delete from public.impact_records;
set local session_replication_role = origin;
select pg_temp.trip(50), pg_temp.trip(51), pg_temp.trip(52), pg_temp.trip(53);
set local session_replication_role = replica;
update public.trips set status = 'scheduled', route_status = 'ready', osrm_dataset_version = 'x', base_distance_m = 20000,
  route_distance_m = 22000, driver_id = pg_temp.uid((array['U-NEW', 'ADM', 'U-DRV', 'U-SUS'])[right(id::text, 2)::int - 49]),
  seats_total = 4, seats_booked = 4,
  departure_at = departure_at + (right(id::text, 2)::int - 50) * interval '1 day',
  latest_arrival_at = latest_arrival_at + (right(id::text, 2)::int - 50) * interval '1 day',
  planned_arrival_at = planned_arrival_at + (right(id::text, 2)::int - 50) * interval '1 day',
  window_end_at = window_end_at + (right(id::text, 2)::int - 50) * interval '1 day'
where id::text like 'a2800000-0000-4000-8000-0000000007%';
-- U-CXL holds a seat on trips 50 and 51, which it will cancel, and rides on 53. MOD's one ride, on 52, is none of its business.
create temp table seats (p text, trip int, no int, seq int, leg int);
insert into seats values ('U-CXL', 50, 1, 1, 1100), ('U-INV', 50, 2, 2, 2300), ('U-PIN', 50, 3, 3, 3100), ('U-UNR', 50, 4, 4, 4700),
  ('U-CXL', 51, 5, 1, 1300), ('U-REQ', 51, 6, 2, 2700), ('U-BLK', 51, 7, 3, 3300), ('U-PAST', 51, 8, 4, 4100),
  ('MOD', 52, 9, 1, 5000), ('U-CXL', 53, 10, 1, 1700), ('U-ACC', 53, 11, 2, 2900);
do $$
declare
  x record;
  t uuid;
  b uuid;
begin
  for x in select * from seats loop
    t := ('a2800000-0000-4000-8000-0000000007' || x.trip)::uuid;
    update b1 set driver_id = (select driver_id from public.trips where id = t),
      window_start_at = (select departure_at from public.trips where id = t),
      window_end_at = (select window_end_at from public.trips where id = t);
    b := pg_temp.seat(x.p, x.no, t, 'confirmed');
    set local session_replication_role = replica;
    insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, leg_distance_m, status, planned_eta_at)
    select t, x.seq, 'pickup', pg_temp.uid(x.p), b, 'SRID=4326;POINT(35.6 33.95)', 'x', x.leg, 'pending', now() + interval '1 day';
    update public.bookings set pickup_stop_id = (select id from public.trip_stops where booking_id = b), direct_distance_m = 15000
    where id = b;
  end loop;
end $$;
set local session_replication_role = replica;
insert into public.trip_stops (trip_id, seq, kind, point, label, leg_distance_m, status)
select id, 5, 'destination', 'SRID=4326;POINT(35.56 33.86)', 'c', 6100 + right(id::text, 2)::int, 'pending'
from public.trips where id::text like 'a2800000-0000-4000-8000-0000000007%';
set local session_replication_role = origin;

select tests.authenticate_as('U-CXL');
select is((select count(leg_distance_m) from public.trip_stops where trip_id in
    ('a2800000-0000-4000-8000-000000000750', 'a2800000-0000-4000-8000-000000000751')), 10::bigint, 'with a confirmed seat, the reader reads every stop''s leg');
select is(public.cancel_booking('a3300000-0000-4000-8000-000000000701', 'occurrence', true, null) ->> 'status',
  'cancelled_by_passenger', 'it cancels the seat on the first trip');
select is(public.cancel_booking('a3300000-0000-4000-8000-000000000705', 'occurrence', true, null) ->> 'status',
  'cancelled_by_passenger', 'and on the second');
select is((select count(leg_distance_m) from public.trip_stops where trip_id in
    ('a2800000-0000-4000-8000-000000000750', 'a2800000-0000-4000-8000-000000000751')), 0::bigint, 'it reads them no more, but it has read them');
select set_config('role', 'none', true);

set local session_replication_role = replica;
update public.bookings set status = 'completed' where id::text like 'a3300000-0000-4000-8000-0000000007%' and status = 'confirmed';
set local session_replication_role = origin;
select private.freeze_impact(id, now() - interval '30 hours') from public.trips
where id::text like 'a2800000-0000-4000-8000-0000000007%';
select is((select count(*) from public.impact_records), 9::bigint, 'nine passengers ride');
-- The job closes through the day before its run, so on a semester's first day it has no day to close and would answer 0
-- whoever rode: it then runs at noon of the second day. Any other day this is now().
create function pg_temp.run_at() returns timestamptz language sql stable as $$
  select greatest(now(), (private.semester_start((now() at time zone 'Asia/Beirut')::date) + 1 + time '12:00')
    at time zone 'Asia/Beirut') $$;
select is(private.job_close_impact_steps(pg_temp.run_at()), 0,
  'no step: without the trips it knows, the two it cancelled among them, the reader would be left with one person''s ride');
select is(private.impact_community(pg_temp.run_at()), null, 'so nothing is published');
-- Four more people, on trips of their own, make five it knows nothing of.
create temp table r9 as select * from public.impact_records limit 1;
do $$
declare
  x record;
  t uuid;
  b uuid;
begin
  for x in select * from unnest(array['U-NEW', 'U-DRV', 'U-SUS', 'ADM']) with ordinality as u (p, n) loop
    t := pg_temp.trip(60 + x.n::int);
    b := pg_temp.seat(x.p, 60 + x.n::int, t, 'completed');
    set local session_replication_role = replica;
    insert into public.impact_records
    select (jsonb_populate_record(null::public.impact_records, to_jsonb(r) || jsonb_build_object(
      'booking_id', b, 'trip_id', t, 'created_at', now() - interval '30 hours'))).*
    from r9 as r;
    set local session_replication_role = origin;
  end loop;
end $$;
select is(private.job_close_impact_steps(pg_temp.run_at()), 1, 'with five passengers it knows nothing of, the step closes');
select * from finish();
rollback;
