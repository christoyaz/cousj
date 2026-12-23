-- B38, the trip day's two reads (03 §4.7 get_navigation_stops; 05 M37, M40; 04 §4.4.2; 02 §6.8.1; decisions log,
-- 17 Dec 2026). get_navigation_stops: the trip's driver reads the pending stops in route order, then the campus point
-- (a to-campus trip) or the driver's own end (a from-campus trip). get_trip_wrap_up: the driver reads every live seat
-- of a running or ended trip with its rider, a passenger only their own seat, with the arrival, the no-show mark and
-- `late` (null until B38c). The matrix rows (security/rpc-matrix.yaml) prove who may call; this file proves what each
-- answers. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(61);
set local search_path = "$user", public, extensions;
-- The fixtures are moved by hand below (as the owner), past the transition triggers; the reads need none of them.
set local session_replication_role = replica;

-- Runs one statement as a persona: 'ok', or '<SQLSTATE>:<message>' with nothing kept.
create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message;
end;
$$;
-- The result of a persona's statement.
create function pg_temp.result_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
create function pg_temp.nav(p_code text) returns jsonb
language sql as $$
  select pg_temp.result_as(p_code, $q$select public.get_navigation_stops('a2800000-0000-4000-8000-000000000001')$q$)
$$;
create function pg_temp.wrap(p_code text) returns jsonb
language sql as $$
  select pg_temp.result_as(p_code, $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$)
$$;
-- The seats of a wrap-up, as a sorted list of booking ids.
create function pg_temp.seat_ids(p_wrap jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(b ->> 'booking_id' order by b ->> 'booking_id'), '{}') from jsonb_array_elements(p_wrap -> 'bookings') as b
$$;

-- 1. The shape and the grants (03 §1.1).
select has_function('public', 'get_navigation_stops', array['uuid'], 'public.get_navigation_stops(uuid) exists');
select has_function('public', 'get_trip_wrap_up', array['uuid'], 'public.get_trip_wrap_up(uuid) exists');
select ok(has_function_privilege('authenticated', 'public.get_navigation_stops(uuid)', 'execute'),
  'authenticated may execute get_navigation_stops');
select ok(has_function_privilege('authenticated', 'public.get_trip_wrap_up(uuid)', 'execute'),
  'authenticated may execute get_trip_wrap_up');
select ok(not has_function_privilege('anon', 'public.get_navigation_stops(uuid)', 'execute'),
  'anon may not execute get_navigation_stops');
select ok(not has_function_privilege('anon', 'public.get_trip_wrap_up(uuid)', 'execute'),
  'anon may not execute get_trip_wrap_up');

-- 2. get_navigation_stops on T1 (to campus, scheduled): B1's pickup, then the campus point. The origin is never
-- listed, nor U-CXL's removed pickup.
select is(jsonb_array_length(pg_temp.nav('U-DRV') -> 'stops'), 2, 'the driver gets the pickup and the campus');
select is(pg_temp.nav('U-DRV') ->> 'direction', 'to_campus', 'the direction is given');
select is(pg_temp.nav('U-DRV') #>> '{stops,0,kind}', 'pickup', 'the pickup comes first');
select is(pg_temp.nav('U-DRV') #>> '{stops,0,label}', 'Zouk Mosbeh roundabout', 'its label is the public corner');
select is((pg_temp.nav('U-DRV') #>> '{stops,0,lat}')::numeric, 33.9532, 'its latitude');
select is((pg_temp.nav('U-DRV') #>> '{stops,0,lng}')::numeric, 35.6106, 'its longitude');
select is(pg_temp.nav('U-DRV') #>> '{stops,1,kind}', 'campus', 'the campus point comes last');
select is(pg_temp.nav('U-DRV') #>> '{stops,1,label}', (select short_name from public.campuses where code = 'CST'),
  'the campus point is labelled with its short name');
select is((pg_temp.nav('U-DRV') #>> '{stops,1,lat}')::double precision,
  (select extensions.st_y(location::extensions.geometry) from public.campuses where code = 'CST'),
  'the campus point is the campus''s reference point (latitude)');
select is((pg_temp.nav('U-DRV') #>> '{stops,1,lng}')::double precision,
  (select extensions.st_x(location::extensions.geometry) from public.campuses where code = 'CST'),
  'the campus point is the campus''s reference point (longitude)');
select ok(pg_temp.nav('U-DRV') #>> '{stops,0,booking_id}' is null and pg_temp.nav('U-DRV') #>> '{stops,0,owner_id}' is null,
  'no stop names its rider or its booking');
-- B38b: the driver's phone times the legs with the server's factor for this hour and the pickup wait (04 §5.6).
select is((pg_temp.nav('U-DRV') ->> 'tod_factor')::numeric, private.tod_factor(now()), 'the factor of this hour is given');
select is(pg_temp.nav('U-DRV') -> 'dwell_s', private.setting('trip.pickup_dwell_s'), 'and the pickup dwell, in seconds');

-- Only the trip's driver, whoever else is linked to it.
select is(pg_temp.run_as('U-ACC', $q$select public.get_navigation_stops('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'B1''s passenger is told not_found');
select is(pg_temp.run_as('U-REQ', $q$select public.get_navigation_stops('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'a requester is told not_found');
select is(pg_temp.run_as('U-UNR', $q$select public.get_navigation_stops('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'an unrelated member is told not_found');
select is(pg_temp.run_as('U-DRV', $q$select public.get_navigation_stops('a2800000-0000-4000-8000-0000000000ff')$q$),
  'PT404:not_found', 'an unknown trip is not_found');

-- A seat that is on board has passed its pickup; its stop is not listed again.
update public.bookings set status = 'boarded', boarded_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select is(jsonb_array_length(pg_temp.nav('U-DRV') -> 'stops'), 1, 'a boarded seat''s pickup is not a pending stop');
select is(pg_temp.nav('U-DRV') #>> '{stops,0,kind}', 'campus', 'only the campus is left');
-- An absent or cancelled seat has no pending stop, even if its stop row were still pending.
update public.bookings set status = 'no_show', boarded_at = null, absent_marked_at = now()
where id = 'a3300000-0000-4000-8000-000000000001';
select is(jsonb_array_length(pg_temp.nav('U-DRV') -> 'stops'), 1, 'an absent seat has no pending stop');
update public.bookings set status = 'confirmed', absent_marked_at = null where id = 'a3300000-0000-4000-8000-000000000001';
-- A stop with no point cannot be navigated.
update public.trip_stops set point = null where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(jsonb_array_length(pg_temp.nav('U-DRV') -> 'stops'), 1, 'a stop without a point is left out');
update public.trip_stops set point = 'SRID=4326;POINT(35.6106 33.9532)'
where booking_id = 'a3300000-0000-4000-8000-000000000001';

-- A from-campus trip: the seat is dropped off (its dropoff stays while it is on board), the end is the driver's own.
create temp table saved as
select t.latest_arrival_at, s.promised_at from public.trips as t, public.trip_stops as s
where t.id = 'a2800000-0000-4000-8000-000000000001' and s.booking_id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set direction = 'from_campus', latest_arrival_at = null where id = 'a2800000-0000-4000-8000-000000000001';
update public.trip_stops set kind = 'dropoff', promised_at = null where booking_id = 'a3300000-0000-4000-8000-000000000001';
update public.trip_stops set label = 'Kaslik', point = 'SRID=4326;POINT(35.6267 33.9817)'
where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
update public.bookings set status = 'boarded', boarded_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.nav('U-DRV') #>> '{stops,0,kind}', 'dropoff', 'a boarded seat''s dropoff is still pending');
select is(pg_temp.nav('U-DRV') #>> '{stops,1,kind}', 'destination', 'a from-campus trip ends at the driver''s own end');
select is(pg_temp.nav('U-DRV') #>> '{stops,1,label}', 'Kaslik', 'with its label');
select is(jsonb_array_length(pg_temp.nav('U-DRV') -> 'stops'), 2, 'and no campus point is added');
update public.trips set direction = 'to_campus', latest_arrival_at = (select latest_arrival_at from saved)
where id = 'a2800000-0000-4000-8000-000000000001';
update public.trip_stops set kind = 'pickup', promised_at = (select promised_at from saved)
where booking_id = 'a3300000-0000-4000-8000-000000000001';
update public.bookings set status = 'confirmed', boarded_at = null where id = 'a3300000-0000-4000-8000-000000000001';

-- The trip's state: scheduled, boarding and in progress are served; the rest is invalid_state.
update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001';
select is(jsonb_array_length(pg_temp.nav('U-DRV') -> 'stops'), 2, 'a boarding trip is served');
update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001';
select is(jsonb_array_length(pg_temp.nav('U-DRV') -> 'stops'), 2, 'a running trip is served');
update public.trips set status = 'arrived' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-DRV', $q$select public.get_navigation_stops('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'an arrived trip has nothing to navigate to');
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-DRV', $q$select public.get_navigation_stops('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'a cancelled trip has nothing to navigate to');

-- 3. get_trip_wrap_up: not before the trip runs.
update public.trips set status = 'scheduled', cancelled_at = null where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-DRV', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'a scheduled trip has no wrap-up for its driver');
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'nor for its passenger');

-- The trip has arrived; B1 completed by the driver's tap; U-CXL's old seat (cancelled 1 h ago) is made a completed one
-- for the second-seat checks below, and U-CXL's cancelled stop stays removed.
update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'driver_tap'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'completed', completed_at = now() - interval '1 minute', arrival_source = 'driver_tap'
where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.wrap('U-DRV') ->> 'trip_status', 'arrived', 'the driver''s wrap-up names the trip''s state');
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')), array['a3300000-0000-4000-8000-000000000001'],
  'the driver reads every live seat, not a cancelled one');
select is(pg_temp.wrap('U-DRV') #>> '{bookings,0,status}', 'completed', 'the seat is completed');
select is(pg_temp.wrap('U-DRV') #>> '{bookings,0,arrival,source}', 'driver_tap', 'its arrival came from the driver''s tap');
select ok((pg_temp.wrap('U-DRV') #>> '{bookings,0,arrival,at}')::timestamptz
  = (select completed_at from public.bookings where id = 'a3300000-0000-4000-8000-000000000001'),
  'its arrival time is the booking''s completed_at');
select is(jsonb_typeof(pg_temp.wrap('U-DRV') #> '{bookings,0,late}'), 'null', 'late is present and null until B38c');
select is(jsonb_typeof(pg_temp.wrap('U-DRV') #> '{bookings,0,no_show}'), 'null', 'no no-show on a completed seat');
select is(pg_temp.wrap('U-DRV') #>> '{bookings,0,rider,first_name}', 'Maya', 'the driver sees the rider');
select is(pg_temp.wrap('U-DRV') #>> '{bookings,0,rider,last_name}', 'Khoury', 'by full name');

-- The passenger reads only their own seat, without a rider key.
select is(pg_temp.seat_ids(pg_temp.wrap('U-ACC')), array['a3300000-0000-4000-8000-000000000001'], 'the passenger reads their seat');
select ok(not (pg_temp.wrap('U-ACC') -> 'bookings' -> 0 ? 'rider'), 'a passenger''s seat carries no rider');
update public.bookings set status = 'completed', cancelled_at = null, completed_at = now(), arrival_source = 'driver_tap'
where id = 'a3300000-0000-4000-8000-000000000002';
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')),
  array['a3300000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002'], 'the driver reads both seats');
select is(pg_temp.seat_ids(pg_temp.wrap('U-ACC')), array['a3300000-0000-4000-8000-000000000001'],
  'a passenger never reads another passenger''s seat');
select is(pg_temp.seat_ids(pg_temp.wrap('U-CXL')), array['a3300000-0000-4000-8000-000000000002'],
  'the other passenger reads only theirs');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now(), completed_at = null, arrival_source = null
where id = 'a3300000-0000-4000-8000-000000000002';
select is(pg_temp.run_as('U-CXL', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'a cancelled seat has no wrap-up');
select is(pg_temp.run_as('U-REQ', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'a requester has none');
select is(pg_temp.run_as('U-UNR', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'an unrelated member has none');
select is(pg_temp.run_as('U-DRV', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-0000000000ff')$q$),
  'PT404:not_found', 'an unknown trip is not_found');

-- A no-show mark: its role, when, and the contest window (the passenger and the driver both read it).
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until, created_at)
select u.user_id, 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '24 hours', now()
from tests.personas as u where u.code = 'U-ACC';
update public.bookings set status = 'no_show', completed_at = null, arrival_source = null, absent_marked_at = now()
where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.wrap('U-DRV') #>> '{bookings,0,no_show,by}', 'passenger', 'the mark is the passenger''s');
select is(pg_temp.wrap('U-DRV') #>> '{bookings,0,no_show,status}', 'pending', 'it is pending');
select ok((pg_temp.wrap('U-ACC') #>> '{bookings,0,no_show,contest_until}')::timestamptz > now() + interval '23 hours',
  'the passenger reads the contest window');
select is(jsonb_typeof(pg_temp.wrap('U-ACC') #> '{bookings,0,arrival}'), 'null', 'a seat that did not arrive has no arrival');

-- A block between the passenger and the driver hides the seat both ways (DM-7).
update public.bookings set status = 'completed', completed_at = now(), arrival_source = 'driver_tap', absent_marked_at = null
where id = 'a3300000-0000-4000-8000-000000000001';
insert into public.blocks (blocker_id, blocked_id)
select d.user_id, a.user_id from tests.personas as d, tests.personas as a where d.code = 'U-DRV' and a.code = 'U-ACC';
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'a blocked passenger is told not_found');
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')), '{}'::text[], 'the driver''s list leaves the blocked rider out');

select * from finish();
rollback;
