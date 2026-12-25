-- B38 part 2c, the arrival and the end of the trip (design 03 §3.1 TR-6, TR-7, TR-8; §3.5 BK-6, BK-13; §3.9; §4.7
-- report_arrival, confirm_arrival, interrupt_trip; §6 auto-close and trip-tick's job_complete_trips; §8.5 T-ARR-1,
-- T-ARR-5, T-ARR-6's auto-close part, T-ARR-8, T-NS-6; §8.10 T-VER-2, T-VER-3, T-VER-4, T-VER-9 on rows this file
-- writes). « Arrived » and « Dropped off » (the driver), « I've arrived safely » (the passenger) and the auto-close
-- complete the seats on board and arrive the trip once none is left; the trip completes 24 h after with every seat
-- final and nothing open; an interrupt cancels a running trip. Recorded, no money. T1 is moved in time as the owner.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(176);
set local search_path = "$user", public, extensions;

-- T1, its stops, bookings and request, moved so that T1 departs at p_dep (as the owner).
create function pg_temp.move_t1(p_dep timestamptz) returns void
language plpgsql as $$
declare
  d interval;
begin
  select p_dep - t.departure_at into d from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set departure_at = departure_at + d, latest_arrival_at = latest_arrival_at + d,
    planned_arrival_at = planned_arrival_at + d, window_end_at = window_end_at + d,
    occurrence_date = ((departure_at + d) at time zone 'Asia/Beirut')::date
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set planned_eta_at = planned_eta_at + d, promised_at = promised_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set window_start_at = window_start_at + d, window_end_at = window_end_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.ride_requests set expires_at = expires_at + d where trip_id = 'a2800000-0000-4000-8000-000000000001';
end;
$$;

-- Runs one statement as a persona and keeps its effects: 'ok', or '<SQLSTATE>:<message>' with nothing kept.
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
-- The result of a persona's statement, kept.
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
-- The detail of the error a persona's statement raises (nothing kept).
create function pg_temp.detail_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_detail::jsonb;
end;
$$;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.t1() returns public.trips
language sql stable as $$ select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.b1() returns public.bookings
language sql stable as $$ select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001' $$;
create function pg_temp.b2() returns public.bookings
language sql stable as $$ select * from public.bookings where id = 'a3300000-0000-4000-8000-0000000000b2' $$;
create function pg_temp.verified(p_code text) returns timestamptz
language sql stable as $$ select verified_at from public.profiles where id = pg_temp.uid(p_code) $$;
create function pg_temp.notes(p_code text, p_type text) returns integer
language sql stable as $$ select count(*)::int from public.notifications as n join tests.personas as p
  on p.user_id = n.user_id where p.code = p_code and n.type = p_type $$;
create function pg_temp.events(p_booking uuid, p_kind text) returns integer
language sql stable as $$ select count(*)::int from public.arrival_events
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and booking_id is not distinct from p_booking
    and kind = p_kind $$;

-- What the fixtures hold before this file writes anything; fresh() puts T1 back to it, as the owner, with the status
-- and append-only triggers off (no transition writes this).
create temp table baseline as
select (select max(id) from public.arrival_events) as last_event,
  (select max(id) from public.reliability_events) as last_mark;
delete from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'; -- DP1, the matrix's planted contest

-- T1 departing at p_dep in p_trip, B1 in p_b1 (live seats counted), no B2, nothing this file wrote, nobody verified.
create function pg_temp.fresh(p_dep timestamptz, p_trip text, p_b1 text) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.trip_stops where booking_id = 'a3300000-0000-4000-8000-0000000000b2';
  delete from public.bookings where id = 'a3300000-0000-4000-8000-0000000000b2';
  delete from public.arrival_events where id > (select last_event from baseline);
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.reliability_events where id > (select last_mark from baseline);
  delete from public.notifications;
  update public.profiles set verified_at = null where id in (pg_temp.uid('U-ACC'), pg_temp.uid('U-INV'),
    pg_temp.uid('U-DRV'));
  update public.trip_stops set status = 'pending'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'done';
  update public.trip_stops set status = 'pending' where booking_id = 'a3300000-0000-4000-8000-000000000001';
  update public.bookings set status = p_b1::public.booking_status, status_before_dispute = null, completed_at = null,
    arrival_source = null, late_by_s = null, boarded_at = case when p_b1 = 'boarded' then p_dep end, at_pickup_at = null,
    absent_marked_at = null, driver_no_show_reported_at = null, pickup_code_at = null,
    cancelled_at = case when p_b1 like 'cancelled%' then now() end, cancel_reason_code = null,
    cancel_reason_text = null, cancel_lead_s = null, late_cancel = null
  where id = 'a3300000-0000-4000-8000-000000000001';
  update public.trips set status = p_trip::public.trip_status, boarding_at = null,
    started_at = case when p_trip = 'in_progress' then p_dep end, arrived_at = null, completed_at = null,
    arrival_source = null, late_status = null, late_by_s = null, cancelled_at = null, cancelled_by = null,
    cancel_reason_code = null,
    cancel_reason_text = null, late_cancel = null,
    seats_booked = case when p_b1 in ('confirmed', 'boarded') then 1 else 0 end
  where id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
  perform pg_temp.move_t1(p_dep);
end;
$$;
-- B2: U-INV's seat on T1 in p_status, its own pickup (a public corner), the same leg as B1's.
create function pg_temp.add_b2(p_status text) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
    window_start_at, window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, boarded_at)
  select 'a3300000-0000-4000-8000-0000000000b2', t.id, pg_temp.uid('U-INV'), t.driver_id,
    p_status::public.booking_status, 'Zouk Mosbeh roundabout', 660, t.departure_at, t.window_end_at,
    now() - interval '1 day', t.edit_seq, 660, case when p_status = 'boarded' then t.departure_at end
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
    leg_distance_m, leg_duration_s, status)
  select b.trip_id, 3, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6106 33.9532)', b.pickup_label,
    t.departure_at + interval '11 minutes', t.departure_at + interval '11 minutes', 7200, 660, 'pending'
  from public.bookings as b join public.trips as t on t.id = b.trip_id
  where b.id = 'a3300000-0000-4000-8000-0000000000b2';
  update public.bookings as b set pickup_stop_id = s.id from public.trip_stops as s
  where s.booking_id = b.id and b.id = 'a3300000-0000-4000-8000-0000000000b2';
  update public.trips set seats_booked = seats_booked + case when p_status in ('confirmed', 'boarded') then 1 else 0 end
  where id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;

-- The driver typed this seat's pickup code (as the owner): only a seat boarded by code earns its passenger the
-- Verified mark, and only a drive with one earns its driver the mark (DL-19, decisions log 16 Dec 2026;
-- 41-pickup-code.test.sql proves the code itself and the seats that earn nothing).
create function pg_temp.by_code(p_booking uuid) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.bookings set pickup_code_at = now() where id = p_booking;
  set local session_replication_role = origin;
end;
$$;

-- 1. The functions' shape (03 §1.1) and the auto-close schedule (03 §6).
select has_function('public', f, f || ' exists')
from unnest(array['report_arrival', 'confirm_arrival', 'interrupt_trip']) as f;
select has_function('private', f, f || ' exists')
from unnest(array['complete_booking', 'arrive_trip', 'job_auto_close', 'job_complete_trips']) as f;
select is((select bool_and(p.prosecdef = (n.nspname = 'public' or p.proname like 'job\_%')
      and p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
    join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public', 'report_arrival'), ('public', 'confirm_arrival'),
      ('public', 'interrupt_trip'), ('private', 'complete_booking'), ('private', 'arrive_trip'),
      ('private', 'job_auto_close'), ('private', 'job_complete_trips'))), true,
  'the RPCs and the jobs are security definer, the inner steps run as their caller; all with an empty search_path');
select is(has_function_privilege(r, f, 'execute'), false, r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['private.job_auto_close(timestamptz)', 'private.job_complete_trips(timestamptz)']) as f;
select is((select schedule from cron.job where jobname = 'auto-close'), '2-59/5 * * * *',
  'auto-close runs every 5 minutes at offset 2 (03 §6)');

-- 2. report_arrival's guards (T-ARR-1).
select pg_temp.fresh(now() + interval '10 minutes', 'boarding', 'confirmed');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', null)$$), '^PT409:too_early$',
  'T-ARR-1, PT-ARR-02: « Arrived » before the departure: too_early');
select is((pg_temp.detail_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', null)$$) ->> 'opens_at')::timestamptz,
  (pg_temp.t1()).departure_at, 'its detail.opens_at is the departure');
-- B1's leg is 660 s, so a tap before the departure + max(300 s, 0.5 × 660 s) = 330 s is too early (03 §3.9).
select pg_temp.fresh(now() - interval '5 minutes', 'boarding', 'confirmed');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', null)$$), '^PT409:confirm_early_required$',
  'T-ARR-1: too early after the departure: confirm_early_required');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'arrived'), 0, 'and nothing is stored');
select is((pg_temp.b1()).status::text, 'confirmed', 'B1 is still confirmed');
select matches(pg_temp.run_as('U-ACC', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', null, '{}', true)$$), '^PT404:not_found$',
  'the passenger cannot tap « Arrived »');
select matches(pg_temp.run_as('U-REQ', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', null, '{}', true)$$), '^PT404:not_found$',
  'nor a stranger');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', null, null, '{}', true)$$), '^PT400:invalid_input$', 'no client_event_id: invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'geofence', 'c6000000-0000-4000-8000-000000000001', null, '{}', true)$$), '^PT400:invalid_input$',
  'a geofence while the live-location switch is off (it is, here): invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'passenger_tap', 'c6000000-0000-4000-8000-000000000001', null, '{}', true)$$), '^PT400:invalid_input$',
  'a source other than driver_tap: invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', null, '{"lat": 33.95, "lng": 35.61}', true)$$),
  '^PT400:invalid_input$', 'T-ARR-4: evidence with a coordinate: invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    '{}'::uuid[], 'driver_tap', 'c6000000-0000-4000-8000-000000000001', null, '{}', true)$$), '^PT400:invalid_input$',
  'an empty list: invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000003'::uuid], 'driver_tap', 'c6000000-0000-4000-8000-000000000001', null,
    '{}', true)$$), '^PT400:invalid_input$', 'a booking of another trip (T2): invalid_input');

-- 3. The confirmed early tap (T-ARR-1, T-ARR-8, BK-6, TR-6, T-VER-2).
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', now() + interval '1 hour',
    '{"dist_bucket": "le150", "acc_bucket": "le20"}', true)$$), 'ok', 'confirmed, the early tap is stored');
select is((pg_temp.b1()).status::text, 'completed', 'BK-6: B1 is completed');
select is((pg_temp.b1()).completed_at, now(), 'completed_at is the tap');
select is((pg_temp.b1()).arrival_source::text, 'driver_tap', 'by the driver''s tap');
select is((select flags from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and kind = 'arrived'), array['too_early']::public.arrival_flag[], 'its arrived event carries the too_early flag');
select is((select effective_ts from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and kind = 'arrived'), now(), 'T-ARR-8: a device time in the future is clamped to received_at');
select is((select evidence from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and kind = 'arrived'), '{"dist_bucket": "le150", "acc_bucket": "le20"}'::jsonb, 'with its buckets');
select is(pg_temp.events(null, 'arrived') - 1, 1, 'and one trip-level arrived event (beside the fixture AE1)');
select is((select status::text from public.trip_stops where booking_id = 'a3300000-0000-4000-8000-000000000001'),
  'done', 'B1''s pickup is done');
select is((pg_temp.t1()).status::text, 'arrived', 'TR-6: no seat left on board, T1 has arrived');
select is((pg_temp.t1()).seats_booked, 0::smallint, 'the completed seat leaves the counter (review round 1, low 2)');
select is((pg_temp.t1()).arrived_at, now(), 'arrived_at is the tap');
select is((pg_temp.t1()).arrival_source::text, 'driver_tap', 'by the driver''s tap');
select is((pg_temp.t1()).started_at, now(), 'the clock started it first (TR-3)');
select is((select count(*)::int from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001'
    and status = 'pending'), 0, 'every stop of the trip is done');
select is(pg_temp.verified('U-ACC'), now(), 'T-VER-2: B1''s passenger is verified at the completion');
select is(pg_temp.verified('U-DRV'), null, 'T-VER-3: the driver is not, while the trip is only arrived');
select is(pg_temp.notes('U-ACC', 'arrival.recorded'), 1, 'U-ACC is told arrival.recorded (confirm or contest)');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000001', null, '{}', true)$$), 'ok',
  'PT-ARR-03: a replayed device event (the same client_event_id) is accepted');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'arrived'), 1,
  'PT-ARR-03: and processed once: it stores nothing more');
select is(pg_temp.notes('U-ACC', 'arrival.recorded'), 1, 'nor tells anyone again');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000002', null, '{}', true)$$), '^PT409:invalid_state$',
  'a new tap on an arrived trip: invalid_state');

-- 4. « Dropped off » (a list), then « I've arrived safely » from the last passenger (TR-6 by the passenger).
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'boarded');
select pg_temp.add_b2('boarded');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select pg_temp.by_code('a3300000-0000-4000-8000-0000000000b2');
select is(pg_temp.result_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-0000000000b2'::uuid], 'driver_tap', 'c6000000-0000-4000-8000-000000000003',
    null)$$),
  jsonb_build_object('completed_booking_ids', jsonb_build_array('a3300000-0000-4000-8000-0000000000b2'),
    'disputed_booking_ids', '[]'::jsonb, 'trip_status', 'in_progress', 'late_status', null),
  'a clean drop-off of B2: {completed_booking_ids, disputed_booking_ids, trip_status, late_status}');
select is((select flags from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-0000000000b2'
    and kind = 'arrived'), '{}'::public.arrival_flag[], 'a clean tap carries no flag');
select is(pg_temp.events(null, 'arrived') - 1, 0, 'a drop-off writes no trip-level event');
select is((pg_temp.b1()).status::text, 'boarded', 'B1 stays on board');
select is((pg_temp.t1()).seats_booked, 1::smallint, 'one seat left on the counter after the drop-off');
select is((pg_temp.t1()).status::text, 'in_progress', 'so T1 is still in progress');
select is(pg_temp.verified('U-INV'), now(), 'T-VER-2: U-INV is verified');
select matches(pg_temp.run_as('U-DRV', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000001', null)$$), '^PT404:not_found$', 'the driver cannot confirm for B1');
select matches(pg_temp.run_as('U-INV', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000001', null)$$), '^PT404:not_found$', 'nor a co-passenger');
select matches(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    null, null)$$), '^PT400:invalid_input$', 'no client_event_id: invalid_input');
-- The driver had tapped Start trip: the passenger's tap ends such a trip (88-arrived-needs-code has the other case).
set local session_replication_role = replica;
update public.trips set driver_started_at = departure_at where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000001', now() - interval '1 minute')$$), 'ok', 'U-ACC confirms their arrival');
select is((pg_temp.b1()).status::text, 'completed', 'BK-6: B1 is completed');
select is((pg_temp.b1()).arrival_source::text, 'passenger_tap', 'by the passenger''s tap');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'passenger_confirmed'), 1,
  'one passenger_confirmed event');
select is((select source || ':' || actor_id::text from public.arrival_events
    where booking_id = 'a3300000-0000-4000-8000-000000000001' and kind = 'passenger_confirmed'),
  'passenger_tap:' || pg_temp.uid('U-ACC'), 'the passenger''s tap');
select is((pg_temp.t1()).status::text, 'arrived', 'TR-6: the last passenger''s confirmation arrives T1');
select is((pg_temp.t1()).seats_booked, 0::smallint, 'and none after the confirmation');
select is((pg_temp.t1()).arrival_source::text, 'passenger_tap', 'by the passenger''s tap');
select is(pg_temp.verified('U-ACC'), now(), 'T-VER-2: U-ACC is verified');
select is(pg_temp.notes('U-ACC', 'arrival.recorded'), 0, 'a passenger''s own confirmation asks them nothing');
-- U-INV confirms a seat the driver completed: the event is stored, nothing else moves (T-VER-4).
update public.profiles set verified_at = now() - interval '3 days' where id = pg_temp.uid('U-INV');
select is(pg_temp.result_as('U-INV', $$select public.confirm_arrival('a3300000-0000-4000-8000-0000000000b2',
    'c7000000-0000-4000-8000-000000000002', null)$$) ->> 'status', 'completed',
  'a completed seat may be confirmed');
select is(pg_temp.events('a3300000-0000-4000-8000-0000000000b2', 'passenger_confirmed'), 1, 'its event is stored');
select is((pg_temp.b2()).arrival_source::text, 'driver_tap', 'the seat keeps the driver''s completion');
select is(pg_temp.verified('U-INV'), now() - interval '3 days', 'T-VER-4: a second completion leaves verified_at');
select is(pg_temp.run_as('U-INV', $$select public.confirm_arrival('a3300000-0000-4000-8000-0000000000b2',
    'c7000000-0000-4000-8000-000000000003', null)$$), 'ok', 'a second confirmation (a new id) is returned as it is');
select is(pg_temp.events('a3300000-0000-4000-8000-0000000000b2', 'passenger_confirmed'), 1,
  'one confirmation per seat: nothing more is stored');
select is(pg_temp.run_as('U-INV', $$select public.confirm_arrival('a3300000-0000-4000-8000-0000000000b2',
    'c7000000-0000-4000-8000-000000000002', null)$$), 'ok', 'a replay is accepted');
-- confirm_arrival's other guards.
select pg_temp.fresh(now() + interval '10 minutes', 'boarding', 'confirmed');
select matches(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000004', null)$$), '^PT409:too_early$', 'before the departure: too_early');
select is((pg_temp.detail_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000004', null)$$) ->> 'opens_at')::timestamptz,
  (pg_temp.t1()).departure_at, 'its detail.opens_at is the departure');
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'cancelled_by_passenger');
select matches(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-000000000004', null)$$), '^PT409:invalid_state$', 'a cancelled seat: invalid_state');

-- 5. The trip-level « Arrived » skips a no-show seat (T-ARR-5) and disputes a driver_no_show one (T-NS-6, BK-13).
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'confirmed');
select pg_temp.add_b2('boarded');
select is(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$), 'ok', 'U-DRV marks B1 absent');
select is(pg_temp.result_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000004', null)$$) -> 'completed_booking_ids',
  jsonb_build_array('a3300000-0000-4000-8000-0000000000b2'), 'T-ARR-5: « Arrived » completes B2 only');
select is((pg_temp.b1()).status::text, 'no_show', 'B1 stays a no-show');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'arrived'), 0, 'with no arrived event');
select is(pg_temp.verified('U-ACC'), null, 'T-VER-9: a no-show earns nothing');
select is((pg_temp.t1()).status::text, 'arrived', 'T1 has arrived');
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'confirmed');
select is(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000001')$$), 'ok', 'U-ACC reports that the driver did not come');
select pg_temp.move_t1(now() - interval '2 minutes');
select matches(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001'::uuid], 'driver_tap', 'c6000000-0000-4000-8000-00000000000a',
    null)$$), '^PT409:confirm_early_required$',
  'an early claim over a driver_no_show seat also needs the confirmation (review round 1, low 1)');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'arrived'), 0, 'and stores nothing');
select pg_temp.move_t1(now() - interval '30 minutes');
select is(pg_temp.result_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000005', null)$$),
  jsonb_build_object('completed_booking_ids', '[]'::jsonb,
    'disputed_booking_ids', jsonb_build_array('a3300000-0000-4000-8000-000000000001'), 'trip_status', 'arrived',
    'late_status', 'on_time'), 'T-NS-6: « Arrived » covering a driver_no_show seat disputes it');
select is((pg_temp.b1()).status::text, 'disputed', 'B1 is disputed');
select is((pg_temp.b1()).status_before_dispute::text, 'driver_no_show', 'from driver_no_show');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and subject = 'conflicting_no_show' and opened_role = 'system' and status = 'open'), 1,
  'by an open system dispute (BK-13)');
select is((select status::text from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and role = 'driver'), 'disputed', 'which freezes the driver''s mark');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'arrived'), 1, 'the claim is on the timeline');
select is(pg_temp.verified('U-ACC'), null, 'T-VER-9: a disputed seat earns nothing');
-- A driver_no_show seat whose mark is already decided is skipped (review round 2, nit 5).
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'confirmed');
select is(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000004')$$), 'ok', 'U-ACC reports that the driver did not come');
update public.reliability_events set status = 'confirmed', resolved_at = now()
where booking_id = 'a3300000-0000-4000-8000-000000000001' and role = 'driver';
select is(pg_temp.result_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-00000000000b', null)$$) -> 'disputed_booking_ids', '[]'::jsonb,
  'a decided driver mark: the seat is skipped, not disputed');
select is((pg_temp.b1()).status::text, 'driver_no_show', 'B1 stays driver_no_show');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'arrived'), 0, 'with no arrived event');

-- 6. The auto-close (03 §6 auto-close, TR-6 by the cron, T-ARR-6's auto-close part, T-VER-2).
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'boarded');
select pg_temp.add_b2('confirmed');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select pg_temp.by_code('a3300000-0000-4000-8000-0000000000b2');
select is(private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '119 minutes'), 0,
  'before the planned arrival + 2 h nothing closes');
select is((pg_temp.t1()).status::text, 'in_progress', 'T1 still runs');
select is(private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '121 minutes'), 1,
  'T-ARR-6: at the planned arrival + 2 h 01 min the trip is closed');
select is((pg_temp.b1()).status::text, 'completed', 'BK-6: B1 is completed');
select is((pg_temp.b1()).arrival_source::text, 'cron', 'by the cron');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'auto_closed'), 1, 'B1''s auto_closed event');
select is(pg_temp.events(null, 'auto_closed'), 1, 'and a trip-level one');
select is((pg_temp.t1()).status::text, 'arrived', 'TR-6: T1 has arrived');
select is((pg_temp.t1()).arrival_source::text, 'cron', 'by the cron');
select is((pg_temp.t1()).arrived_at, (pg_temp.t1()).planned_arrival_at + interval '121 minutes', 'at p_now');
select is(pg_temp.verified('U-ACC'), (pg_temp.t1()).planned_arrival_at + interval '121 minutes',
  'T-VER-2: U-ACC is verified at the auto-close');
select is(pg_temp.verified('U-INV'), (pg_temp.t1()).planned_arrival_at + interval '121 minutes',
  'and so is U-INV, whose confirmed seat was closed too (every marked member, last, ascending id)');
select is((pg_temp.b2()).arrival_source::text, 'cron', 'B2 by the cron too');
select is(private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '126 minutes'), 0, 'a second run: nothing');
select cmp_ok((select count(*)::int from private.job_runs where job = 'auto-close' and started_at >= now()
    and finished_at is not null and error is null), '>=', 3,
  'each run writes a finished job_runs row (03 §6; review round 1, nit 4; pg_cron may add its own)');
-- A running trip with no seat left on board (every passenger a no-show) is closed too.
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'no_show');
select is(private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '121 minutes'), 1,
  'a trip with no seat on board is closed');
select is((pg_temp.t1()).status::text, 'arrived', 'it has arrived');
select is(pg_temp.events(null, 'auto_closed'), 1, 'with its trip-level event only');

-- 7. job_complete_trips (TR-8, T-VER-3): 24 h after the arrival, every seat final, nothing open.
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'boarded');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000006', null)$$), 'ok', 'U-DRV taps « Arrived »');
select is(private.job_complete_trips(now() + interval '23 hours'), 0, 'inside the contest window: nothing');
select is((pg_temp.t1()).status::text, 'arrived', 'T1 is only arrived');
select is(pg_temp.verified('U-DRV'), null, 'T-VER-3: not verified while only arrived');
select cmp_ok(private.job_trip_tick(now() + interval '24 hours'), '>=', 1,
  'the minute tick completes it at the window''s end (RQ1''s expiry may count too)');
select is((pg_temp.t1()).status::text, 'completed', 'TR-8: T1 is completed');
select is((pg_temp.t1()).completed_at, now() + interval '24 hours', 'completed_at is p_now');
select is(pg_temp.verified('U-DRV'), now() + interval '24 hours',
  'T-VER-3: a drive with a completed seat verifies its driver at completed_at');
select is(private.job_complete_trips(now() + interval '25 hours'), 0, 'a second run: nothing');
-- Set once (T-VER-4): a driver already verified keeps the first instant.
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'boarded');
update public.profiles set verified_at = now() - interval '9 days' where id = pg_temp.uid('U-DRV');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000007', null)$$), 'ok', 'U-DRV taps « Arrived »');
select is(private.job_complete_trips(now() + interval '25 hours'), 1, 'the trip completes');
select is(pg_temp.verified('U-DRV'), now() - interval '9 days', 'T-VER-4: verified_at keeps its first instant');
-- Every passenger a no-show: the trip completes once the mark's window closes, and earns nothing (T-VER-3).
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'confirmed');
select is(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000002')$$), 'ok', 'U-DRV marks B1 absent');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000008', null)$$), 'ok', 'and taps « Arrived » with nobody aboard');
select is((pg_temp.t1()).status::text, 'arrived', 'T1 has arrived');
update public.reliability_events set contest_until = now() + interval '30 hours'
where booking_id = 'a3300000-0000-4000-8000-000000000001' and kind = 'no_show';
select is(private.job_complete_trips(now() + interval '25 hours'), 0, 'a mark still contestable holds the trip');
select cmp_ok(private.job_trip_tick(now() + interval '31 hours'), '>=', 2,
  'the tick confirms the mark, then completes the trip');
select is((pg_temp.t1()).status::text, 'completed', 'T1 is completed');
select is(pg_temp.verified('U-DRV'), null, 'T-VER-3: a drive whose every passenger was a no-show earns nothing');
-- An open dispute holds the trip (03 §3.1 TR-8).
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'confirmed');
select is(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000003')$$), 'ok', 'U-ACC reports that the driver did not come');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-000000000009', null)$$), 'ok', 'U-DRV''s « Arrived » disputes it');
select is(private.job_complete_trips(now() + interval '40 hours'), 0, 'an open dispute holds the trip');
select is((pg_temp.t1()).status::text, 'arrived', 'T1 stays arrived');

-- 8. interrupt_trip (TR-7).
select pg_temp.fresh(now() + interval '1 hour', 'scheduled', 'confirmed');
select matches(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'breakdown', null, 'c8000000-0000-4000-8000-000000000001')$$), '^PT409:invalid_state$',
  'a trip not in progress: invalid_state');
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'boarded');
select matches(pg_temp.run_as('U-ACC', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'breakdown', null, 'c8000000-0000-4000-8000-000000000001')$$), '^PT404:not_found$',
  'the passenger cannot interrupt it');
select matches(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'flat_tyre', null, 'c8000000-0000-4000-8000-000000000001')$$), '^PT400:invalid_input$',
  'a reason outside the four: invalid_input');
select matches(pg_temp.run_as('U-DRV', format($$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'other', %L, 'c8000000-0000-4000-8000-000000000001')$$, repeat('a', 501))), '^PT400:invalid_input$',
  'a note over 500 characters: invalid_input');
select matches(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'other', null, null)$$), '^PT400:invalid_input$', 'no client_event_id: invalid_input');
select is(pg_temp.result_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'accident', 'Rear-ended at the Kaslik exit.', 'c8000000-0000-4000-8000-000000000001')$$),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001', 'status', 'cancelled',
    'cancelled_booking_ids', '[]'::jsonb, 'disputed_booking_ids', jsonb_build_array('a3300000-0000-4000-8000-000000000001')),
  'an accident: the trip is cancelled and the seat on board disputed');
select is((pg_temp.t1()).status::text, 'cancelled', 'TR-7: T1 is cancelled');
select is((pg_temp.t1()).cancel_reason_code::text, 'interrupted', 'as interrupted');
select is((pg_temp.t1()).cancelled_at, now(), 'now');
select is((pg_temp.t1()).late_cancel, false, 'not a late cancel (no mark with these three reasons)');
select is((pg_temp.b1()).status::text, 'disputed', 'B1 is disputed');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and subject = 'interrupted_trip' and opened_role = 'system' and opened_by is null
    and reason_code = 'accident_or_emergency' and note = 'Rear-ended at the Kaslik exit.'), 1,
  'by a system interrupted_trip dispute, the driver''s note kept for staff');
select is((select count(*)::int from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001'
    and id > (select last_mark from baseline)), 0, 'no automatic mark (03 TR-7)');
select is(pg_temp.events(null, 'interrupted'), 1, 'a trip-level interrupted event');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'interrupted'), 1, 'and one for B1');
select is(pg_temp.notes('U-ACC', 'trip.cancelled'), 1, 'U-ACC is told trip.cancelled');
select is(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'accident', 'Rear-ended at the Kaslik exit.', 'c8000000-0000-4000-8000-000000000001')$$), 'ok',
  'a replay is accepted');
select is(pg_temp.events(null, 'interrupted'), 1, 'and stores nothing more');
select is(private.job_complete_trips(now() + interval '40 hours'), 0, 'a cancelled trip never completes');
select is(pg_temp.verified('U-DRV'), null, 'T-VER-3: an interrupted trip earns nothing');
select is(pg_temp.verified('U-ACC'), null, 'T-VER-2: nor its boarded passenger');
-- 'other': the seats on board are cancelled by the driver, late, with one driver mark (BK-10, TR-7).
select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'boarded');
select pg_temp.add_b2('confirmed');
set local session_replication_role = replica;
update public.ride_requests set status = 'pending', closed_reason = null, expires_at = now() + interval '1 hour'
where id = 'a3100000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.result_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'other', null, 'c8000000-0000-4000-8000-000000000002')$$) -> 'cancelled_booking_ids',
  jsonb_build_array('a3300000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-0000000000b2'),
  'other: both seats are cancelled');
select is((pg_temp.b1()).status::text || '/' || (pg_temp.b1()).cancel_reason_code::text || '/'
    || (pg_temp.b1()).late_cancel::text, 'cancelled_by_driver/interrupted/true', 'by the driver, interrupted, late');
select is((pg_temp.t1()).seats_booked, 0::smallint, 'their seats are given back');
select is((pg_temp.t1()).late_cancel, true, 'T1 is a late cancel');
select is((select count(*)::int from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001'
    and id > (select last_mark from baseline) and user_id = pg_temp.uid('U-DRV') and role = 'driver'
    and kind = 'late_cancel' and booking_id is null and status = 'confirmed'), 1, 'one late_cancel mark on the driver');
select is(pg_temp.notes('U-ACC', 'trip.cancelled') + pg_temp.notes('U-INV', 'trip.cancelled'), 2,
  'both passengers are told trip.cancelled');
select is((select count(*)::int from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001'), 0,
  'and nothing is disputed');
select is((select status::text || '/' || closed_reason from public.ride_requests
    where id = 'a3100000-0000-4000-8000-000000000001'), 'cancelled/trip_cancelled',
  'the pending request RQ1 is cancelled with the trip (review round 1, low 3)');

select pg_temp.fresh(now() - interval '30 minutes', 'in_progress', 'no_show');
select is(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001',
    'other', null, 'c8000000-0000-4000-8000-000000000003')$$), 'ok', 'other, with nobody on board');
select is((pg_temp.t1()).late_cancel, false,
  'with no seat on board the trip is not a late cancel, as no mark is written (review round 2, nit 4)');
select is((select count(*)::int from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001'
    and id > (select last_mark from baseline)), 0, 'and no mark');

-- job_runs.error is capped at 1000 characters (02): with 30 failing trips the run still commits, closes the good
-- trip, names the first 20 whole and counts the rest.
select pg_temp.fresh(now() - interval '3 hours', 'in_progress', 'confirmed');
set local session_replication_role = replica;
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, status, started_at)
select ('a2800000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
  ((now() - make_interval(days => n + 5)) at time zone 'Asia/Beirut')::date, t.driver_id, t.campus_id, t.direction,
  t.home_pin, t.home_label, now() - make_interval(days => n + 5), now() - make_interval(days => n + 5, mins => -40),
  now() - make_interval(days => n + 5, mins => -30),
  now() - make_interval(days => n + 5, mins => -60), t.seats_total, 'in_progress', now() - make_interval(days => n + 5)
from public.trips as t, generate_series(1, 30) as n where t.id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
create function tests.refuse_many_arrivals() returns trigger language plpgsql as $$
begin
  if new.trip_id::text like 'a2800000-0000-4000-8000-0000000001%' then
    raise exception using errcode = 'P0001', message = 'planted';
  end if;
  return new;
end;
$$;
create trigger refuse_many_arrivals before insert on public.arrival_events
  for each row execute function tests.refuse_many_arrivals();
-- No row from pg_cron's own run may land between this call and the read of its job_runs row.
lock table private.job_runs in share mode;
select lives_ok($q$ select private.job_auto_close(now()) $q$, '30 failing trips do not fail the auto-close run');
select is((pg_temp.t1()).status::text, 'arrived', 'the good trip is closed');
select is((select r.error from private.job_runs as r where r.job = 'auto-close' order by r.id desc limit 1),
  (select string_agg('a2800000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0') || ': P0001', '; ' order by n desc)
    from generate_series(11, 30) as n) || '; +10 more', 'the first 20 failures are named, the rest counted');

select * from finish();
rollback;
