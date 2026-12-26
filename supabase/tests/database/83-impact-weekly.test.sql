-- B72 with B37 (design 03 §3.6 SB, 04 §8.1): a weekly seat's later dates are booked without a quote, so they take the
-- direct distance of the seat's first booking; and a stale route with a stop it never ran by writes no figure.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(4);
set local search_path = "$user", public, extensions;

create function pg_temp.arrived(p_route_status text, p_direct integer) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.impact_records;
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set status = 'arrived', arrived_at = now() - interval '2 days', completed_at = null,
    route_status = p_route_status::public.route_status, base_distance_m = 20300, route_distance_m = 21500
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set leg_distance_m = 20300
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
  update public.bookings set status = 'completed', completed_at = now() - interval '2 days', direct_distance_m = p_direct
  where id = 'a3300000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;

-- B1 is a later date of a standing seat (no distance of its own); another booking of that seat was quoted at 20.3 km.
select pg_temp.arrived('ready', null);
set session_replication_role = replica;
update public.bookings set series_booking_id = 'a2900000-0000-4000-8000-0000000000f1'
where id in ('a3300000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002');
update public.bookings set direct_distance_m = 20300 where id = 'a3300000-0000-4000-8000-000000000002';
set session_replication_role = origin;
select private.job_complete_trips(now());
select results_eq($$select booking_id, direct_m from public.impact_records$$,
  $$values ('a3300000-0000-4000-8000-000000000001'::uuid, 20300)$$,
  'a later date of a weekly seat is frozen with the distance of the seat''s first booking');

-- A renewal added a stop and no route has run by it (B36's recompute was refused or has not run).
select pg_temp.arrived('stale', 20300);
set session_replication_role = replica;
update public.trips set osrm_dataset_version = '2026-12-01' where id = 'a2800000-0000-4000-8000-000000000001';
-- The added stop comes before B1's: B1's own legs are all there, but the old detour would be split with its rider.
update public.trip_stops set seq = 3 where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
update public.trip_stops set seq = 2 where booking_id = 'a3300000-0000-4000-8000-000000000001';
update public.trip_stops set status = 'pending', leg_distance_m = null, seq = 1
where booking_id = 'a3300000-0000-4000-8000-000000000002';
set session_replication_role = origin;
select is((select count(*)::int from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'
    and status <> 'removed' and seq > 0 and leg_distance_m is null), 1, 'the route never ran by the added stop');
select lives_ok($$select private.job_complete_trips(now())$$, 'the trip completes');
select is((select count(*)::int from public.impact_records), 0, 'and no figure is frozen along that stale route');
select * from finish();
rollback;
