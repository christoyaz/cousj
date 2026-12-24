-- B38c part 1, the late marks (design 03 §3.10, §4.7 get_trip_wrap_up; 04 §6.3; §8.5 T-LATE-1..6; §8.10 T-VER-5's
-- late_arrival part). The arrival instant A, the bands, the trip's and the seats' late_by_s, the driver's one pending
-- mark with its 24 h window, late_arrival.marked to the passengers, not_measured, and the wrap-up's `late`. The
-- geofence rows are written as the owner here: report_arrival takes the source in part 2, the evaluation already
-- reads them. now() is fixed inside the transaction, so every instant below is exact. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(85);
set local search_path = "$user", public, extensions;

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
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.t1() returns public.trips
language sql stable as $$ select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.b1() returns public.bookings
language sql stable as $$ select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001' $$;
create function pg_temp.marks() returns integer
language sql stable as $$ select count(*)::int from public.reliability_events
  where kind::text = 'late_arrival' and trip_id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.notes(p_code text) returns integer
language sql stable as $$ select count(*)::int from public.notifications as n join tests.personas as p
  on p.user_id = n.user_id where p.code = p_code and n.type = 'late_arrival.marked' $$;

create temp table baseline as
select (select max(id) from public.arrival_events) as last_event,
  (select max(id) from public.reliability_events) as last_mark;
delete from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'; -- DP1, the matrix's planted contest

-- T1 in progress since 20 minutes (so a tap now is plain, 03 §3.9), B1 confirmed and its pickup code typed (the
-- passenger's Verified milestone, DL-19), the promise p_late_s seconds before now(); nothing the file wrote.
create function pg_temp.fresh(p_late_s integer) returns void
language plpgsql as $$
declare
  d interval;
begin
  set local session_replication_role = replica;
  delete from public.arrival_events where id > (select last_event from baseline) or (booking_id is null
    and kind = 'arrived' and trip_id = 'a2800000-0000-4000-8000-000000000001'); -- and AE1, the planted tap
  delete from public.reliability_events where id > (select last_mark from baseline);
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.notifications;
  update public.profiles set verified_at = null where id in (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
  update public.trip_stops set status = 'pending'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'done';
  update public.bookings set status = 'confirmed', status_before_dispute = null, completed_at = null,
    arrival_source = null, late_by_s = null, boarded_at = null, at_pickup_at = null, pickup_code_at = now()
  where id = 'a3300000-0000-4000-8000-000000000001';
  select now() - interval '20 minutes' - t.departure_at into d from public.trips as t
  where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set status = 'in_progress', started_at = now() - interval '20 minutes', boarding_at = null,
    driver_started_at = now() - interval '20 minutes', -- the driver tapped Start trip: I've arrived may end it
    arrived_at = null, completed_at = null, arrival_source = null, late_status = null, late_by_s = null,
    seats_booked = 1, departure_at = departure_at + d, planned_arrival_at = planned_arrival_at + d,
    window_end_at = window_end_at + d, occurrence_date = ((departure_at + d) at time zone 'Asia/Beirut')::date,
    latest_arrival_at = now() - pg_catalog.make_interval(secs => p_late_s)
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set planned_eta_at = planned_eta_at + d, promised_at = promised_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set window_start_at = window_start_at + d, window_end_at = window_end_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.ride_requests set expires_at = expires_at + d where trip_id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;
-- The driver's « Arrived » tap, now.
create function pg_temp.tap() returns text
language sql as $$ select pg_temp.run_as('U-DRV', $q$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
  null, 'driver_tap', 'c6000000-0000-4000-8000-0000000000e1', null)$q$) $$;
-- A trip-level arrival event as the owner: the source, the flags, the evidence, received at now() + p_after.
create function pg_temp.event(p_source text, p_flags public.arrival_flag[], p_evidence jsonb, p_after interval)
returns void
language sql as $$ insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id,
    client_ts, received_at, flags, evidence)
  values ('a2800000-0000-4000-8000-000000000001', null, 'arrived', p_source, pg_temp.uid('U-DRV'), gen_random_uuid(),
    now(), now() + p_after, p_flags, p_evidence) $$;

-- 1. The shape.
select has_type('public', 'late_status', 'late_status exists');
select is((select array_agg(e.enumlabel::text order by e.enumsortorder) from pg_catalog.pg_enum as e
    where e.enumtypid = 'public.late_status'::regtype), array['on_time', 'half', 'full', 'not_measured'],
  'late_status is 02''s list');
select ok(exists (select 1 from pg_catalog.pg_enum as e where e.enumtypid = 'public.arrival_source'::regtype
    and e.enumlabel = 'geofence'), 'arrival_source has geofence');
select has_column('public', 'trips', 'late_status', 'trips.late_status');
select has_column('public', 'trips', 'late_by_s', 'trips.late_by_s');
select has_column('public', 'bookings', 'late_by_s', 'bookings.late_by_s');
select is((select bool_and(p.prosecdef and p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
    where p.pronamespace = 'private'::regnamespace and p.proname = 'evaluate_late'), true,
  'private.evaluate_late is security definer with an empty search_path');
select is(has_function_privilege(r, 'private.evaluate_late(uuid, timestamptz)', 'execute'), false,
  r || ' may not execute private.evaluate_late')
from unnest(array['anon', 'authenticated', 'service_role']) as r;
select throws_ok($$insert into public.reliability_events (user_id, role, kind, trip_id, status, minutes_late)
  values (pg_temp.uid('U-DRV'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000001', 'pending', 5)$$,
  '23514', null, 'a mark needs more than 5 minutes (02 §6.8.1)');
select throws_ok($$insert into public.reliability_events (user_id, role, kind, trip_id, status)
  values (pg_temp.uid('U-DRV'), 'driver', 'late_arrival', 'a2800000-0000-4000-8000-000000000001', 'pending')$$,
  '23514', null, 'a late_arrival mark carries minutes_late');
select throws_ok($$update public.trips set late_by_s = 5 where id = 'a2800000-0000-4000-8000-000000000001'$$,
  '23514', null, 'late_by_s without a measured status is refused');

-- 2. The bands (T-LATE-1..4): A is the tap's instant, now(); the promise is 300, 301, 900, 901 s before it.
select pg_temp.fresh(300);
select is(pg_temp.tap(), 'ok', 'T-LATE-1: the tap');
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'on_time:300',
  'T-LATE-1: 300 s late is on time');
select is((pg_temp.b1()).late_by_s, 300, 'the seat carries the trip''s late_by_s');
select is(pg_temp.marks(), 0, 'and no mark');
select is(pg_temp.notes('U-ACC'), 0, 'and no notice');
select pg_temp.fresh(301);
do $$ begin perform pg_temp.tap(); end $$;
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'half:301', 'T-LATE-2: 301 s is half');
select is(pg_temp.marks(), 1, 'one late_arrival mark');
select pg_temp.fresh(900);
do $$ begin perform pg_temp.tap(); end $$;
select is(((pg_temp.t1()).late_status)::text, 'half', 'T-LATE-3: 900 s is half');
select pg_temp.fresh(901);
do $$ begin perform pg_temp.tap(); end $$;
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'full:901', 'T-LATE-4: 901 s is full');
select pg_temp.fresh(-120);
do $$ begin perform pg_temp.tap(); end $$;
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'on_time:0',
  'an arrival before the promise is on time with late_by_s floored at 0');

-- 3. The mark: the driver's, one, pending for 24 h from the receipt, in whole minutes, and the notices.
select pg_temp.fresh(901);
do $$ begin perform pg_temp.tap(); end $$;
select is(pg_temp.marks(), 1, 'one mark for the trip');
select is((select r.user_id || ':' || r.role || ':' || r.status || ':' || r.minutes_late
    from public.reliability_events as r where r.kind::text = 'late_arrival'), pg_temp.uid('U-DRV') || ':driver:pending:16',
  'the driver''s, pending, 901 s rounded up to 16 minutes');
select is((select r.contest_until from public.reliability_events as r where r.kind::text = 'late_arrival'),
  now() + interval '24 hours', 'the contest window is 24 h from now (contest.window)');
select is((select r.booking_id from public.reliability_events as r where r.kind::text = 'late_arrival'), null,
  'a trip-level mark has no booking');
select is(pg_temp.notes('U-ACC'), 1, 'late_arrival.marked reaches the passenger on board');
select is((select n.ctx ->> 'side' || ':' || (n.ctx ->> 'minutes') || ':' || (n.ctx ->> 'late_status')
    || ':' || (n.ctx ->> 'trip_id') from public.notifications as n where n.type = 'late_arrival.marked'
    and n.user_id = pg_temp.uid('U-ACC')), 'passenger:16:full:a2800000-0000-4000-8000-000000000001',
  'with the side, the minutes, the band and the trip (no coordinate, no name)');
select is((pg_temp.b1()).status::text, 'completed', 'the seat is completed as before');
select isnt((select verified_at from public.profiles where id = pg_temp.uid('U-ACC')), null,
  'T-VER-5: the passenger''s Verified mark is earned and a late mark leaves it as it is');
select is((select verified_at from public.profiles where id = pg_temp.uid('U-DRV')), null,
  'T-VER-5: the driver''s Verified mark is not touched by the mark');
select is(private.job_close_contest_windows(now() + interval '25 hours'), 1, 'the window closes after 24 h');
select is((select r.status::text from public.reliability_events as r where r.kind::text = 'late_arrival'), 'confirmed',
  'and the mark is confirmed');

-- 4. The wrap-up (05 M40): `late` per measured seat.
select pg_temp.fresh(901);
do $$ begin perform pg_temp.tap(); end $$;
select is(pg_temp.result_as('U-DRV', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$)
    #> '{bookings,0,late}', jsonb_build_object('minutes', 16, 'mark', true,
    'mark_status', 'pending', 'contest_until', now() + interval '24 hours'),
  'the driver reads minutes, mark, its status and contest_until');
select is(pg_temp.result_as('U-ACC', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$)
    #> '{bookings,0,late,mark}', 'true'::jsonb, 'the passenger reads their own seat''s');
select pg_temp.fresh(300);
do $$ begin perform pg_temp.tap(); end $$;
select is(pg_temp.result_as('U-ACC', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$)
    #> '{bookings,0,late}', jsonb_build_object('minutes', 5, 'mark', false, 'mark_status', null, 'contest_until', null),
  'on time: no mark, no contest');

-- 5. not_measured (T-LATE-6, DL-12): the passenger's tap and the auto-close never measure.
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-0000000000e1')$$), 'ok', 'the passenger confirms');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).late_status || ':' || coalesce((pg_temp.t1()).late_by_s::text, 'null'),
  'arrived:not_measured:null', 'T-LATE-6: the trip arrived by the passenger''s tap is not measured');
select is(pg_temp.marks() + pg_temp.notes('U-ACC') + coalesce((pg_temp.b1()).late_by_s, 0), 0,
  'and there is no mark, no notice and no seat figure');
select is(pg_temp.result_as('U-ACC', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$)
    #> '{bookings,0,late}', 'null'::jsonb, 'and the wrap-up''s late is null');
select pg_temp.fresh(901);
select is(private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '3 hours'), 1, 'the auto-close runs');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).late_status, 'arrived:not_measured',
  'T-LATE-6: an auto-closed trip is not measured');
select is(pg_temp.marks(), 0, 'and carries no mark');

-- 6. The arrival instant by source (04 §6.3, T-LATE-5, T-CAMP-8's trip-level part): rows as the owner, then the
-- evaluation. Promise = now() - 340 s; a tap at now() is 340 s late (half); a clean geofence with dwell 40 s entered
-- at now() - 40 s, 300 s late (on time).
select pg_temp.fresh(340);
select pg_temp.event('driver_tap', '{}', '{}', interval '0');
select pg_temp.event('geofence', '{}', '{"dist_bucket": "le150", "dwell_s": 40}', interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'on_time',
  'a clean geofence beats the driver''s tap: A = effective_ts - dwell_s (entry time)');
select is((pg_temp.t1()).late_by_s, 300, 'late_by_s is measured from the entry');
select pg_temp.fresh(340);
select pg_temp.event('driver_tap', '{}', '{}', interval '0');
select pg_temp.event('geofence', array['mocked']::public.arrival_flag[], '{"dwell_s": 40}', interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'half',
  'a flagged geofence falls back to the tap level: no dwell taken off');
select pg_temp.fresh(340);
select pg_temp.event('geofence', '{}', '{"mocked_seen": true, "dwell_s": 40}', interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'half',
  'a geofence whose evidence says mocked is not clean even with no flag, and counts as a tap');
select pg_temp.fresh(340);
select pg_temp.event('geofence', '{}', '{"dist_bucket": "le2000", "dwell_s": 40}', interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'half',
  'a far geofence (dist_bucket le2000) is not clean');
select pg_temp.fresh(340);
select pg_temp.event('driver_tap', '{}', '{}', interval '0');
select pg_temp.event('geofence', '{}', '{"dist_bucket": "le150", "dwell_s": 40}', interval '14 minutes');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'on_time',
  'T-LATE-5: a clean geofence 14 min after the first event replaces the tap''s A');
select pg_temp.fresh(340);
select pg_temp.event('driver_tap', '{}', '{}', interval '0');
select pg_temp.event('geofence', '{}', '{"dist_bucket": "le150", "dwell_s": 40}', interval '16 minutes');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'half',
  'T-LATE-5: one 16 min after the first event does not');
select pg_temp.fresh(340);
select pg_temp.event('driver_tap', '{}', '{}', interval '0');
select pg_temp.event('geofence', array['offline_late']::public.arrival_flag[], '{"dist_bucket": "le150", "dwell_s": 40}',
  interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'on_time',
  'offline_late is information only (03 §3.9): the geofence stays clean');
select pg_temp.fresh(340);
select pg_temp.event('geofence', '{}', '{"teleport_seen": true, "dwell_s": 40}', interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'half',
  'a geofence whose evidence says teleport is not clean');
-- The grace never drops below 300 s, so a setting of 60 cannot break the mark's check (02 §6.8.1).
update public.app_settings set value = '60'::jsonb where key = 'late.grace_s';
select pg_temp.fresh(200);
do $$ begin perform pg_temp.tap(); end $$;
select is(((pg_temp.t1()).late_status)::text, 'on_time', 'late.grace_s below 300 still gives on_time at 200 s');
-- A seat the passenger completed by their own tap is not a measured seat: a later driver tap measures the trip but
-- marks and notifies no one.
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-0000000000e2')$$), 'ok', 'the passenger confirms first');
select pg_temp.event('driver_tap', '{}', '{}', interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'full',
  'the trip is then measured from the driver''s event');
select is(coalesce((pg_temp.b1()).late_by_s::text, 'null') || ':' || pg_temp.marks() || ':' || pg_temp.notes('U-ACC'),
  'null:0:0', 'but a seat that arrived by its own tap carries no figure, and there is no mark and no notice');

select pg_temp.fresh(340);
do $$ begin perform pg_temp.tap(); end $$;
select is(pg_temp.marks(), 1, 'a half band marks the driver once');
select pg_temp.event('geofence', '{}', '{"dist_bucket": "le150", "dwell_s": 40}', interval '1 minute');
do $$ begin perform private.evaluate_late('a2800000-0000-4000-8000-000000000001', now()); end $$;
select is((select r.status::text || ':' || (pg_temp.t1()).late_status || ':' || (pg_temp.t1()).late_by_s
    from public.reliability_events as r where r.kind::text = 'late_arrival'), 'pending:half:340',
  'a re-evaluation inside the window that finds an earlier arrival lowers nothing: the mark stays pending');
do $$ begin perform private.evaluate_late('a2800000-0000-4000-8000-000000000001', now()); end $$;
select is(pg_temp.marks(), 1, 'and the evaluation is idempotent');

-- A seat the driver dropped off on its own (a per-seat event under another client_event_id) is not measured by a
-- later trip-level tap either.
select pg_temp.fresh(901);
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now(), arrival_source = 'driver_tap'
where id = 'a3300000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
values ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'arrived', 'driver_tap',
  pg_temp.uid('U-DRV'), 'c6000000-0000-4000-8000-0000000000e3', now());
select pg_temp.event('driver_tap', '{}', '{}', interval '0');
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'full', 'the trip is measured');
select is(coalesce((pg_temp.b1()).late_by_s::text, 'null') || ':' || pg_temp.marks() || ':' || pg_temp.notes('U-ACC'),
  'null:0:0', 'but the seat dropped off on its own has no figure, and no mark or notice follows');
-- The earliest A wins among clean geofences (dwell 40 s received first, dwell 200 s second): entry 200 s ago.
select pg_temp.fresh(400);
select pg_temp.event('geofence', '{}', '{"dist_bucket": "le150", "dwell_s": 40}', interval '0');
select pg_temp.event('geofence', '{}', '{"dist_bucket": "le150", "dwell_s": 200}', interval '1 minute');
do $$ begin perform private.evaluate_late('a2800000-0000-4000-8000-000000000001', now()); end $$;
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'on_time:200',
  'the earliest entry is A, not the first event received');

-- 8. Seats dropped one by one are still measured (the LOW of part 1): the last drop-off arrives the trip.
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001']::uuid[], 'driver_tap', 'c6000000-0000-4000-8000-0000000000e5', null)$$),
  'ok', 'the last seat is dropped off by a list');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).late_status || ':' || (pg_temp.t1()).late_by_s,
  'arrived:full:901', 'the trip arrived and is measured at that drop-off');
select is((pg_temp.b1()).late_by_s, 901, 'the seat carries the figure');
select is(pg_temp.marks(), 1, 'with the driver''s mark');
select is((select count(*)::int from public.arrival_events where trip_id = 'a2800000-0000-4000-8000-000000000001'
    and booking_id is null and kind = 'arrived' and id > (select last_event from baseline)), 0,
  'no trip-level event is stored for a list');
-- The live session's end reason stays what 03 §3.16 has it: a list drop-off ends it as last_dropoff, not campus_reached.
select is(private.live_stop_reason('a2800000-0000-4000-8000-000000000001')::text, 'last_dropoff',
  'the end reason of a trip arrived by a list is last_dropoff (03 §3.16)');
-- A list that reports the car far from the campus is a drop-off along the way, not the arrival: not measured.
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001']::uuid[], 'driver_tap', 'c6000000-0000-4000-8000-0000000000e8', null,
    '{"dist_bucket": "gt2000"}'::jsonb)$$), 'ok', 'a list is sent with evidence of more than 2 km from the campus');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).late_status, 'arrived:not_measured',
  'a list flagged far does not measure the trip');
select is(pg_temp.marks() + pg_temp.notes('U-ACC') + coalesce((pg_temp.b1()).late_by_s, 0), 0,
  'and there is no mark, no notice and no seat figure');
-- The same for evidence of a mocked or teleporting device, and a clean call followed by a flagged one (the last call is
-- the arrival, so the flagged one decides: no fallback to an earlier clean call).
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001']::uuid[], 'driver_tap', 'c6000000-0000-4000-8000-0000000000ec', null,
    '{"mocked_seen": true}'::jsonb)$$), 'ok', 'a list is sent with evidence of a mocked location');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).late_status, 'arrived:not_measured',
  'a list flagged mocked does not measure the trip');
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001']::uuid[], 'driver_tap', 'c6000000-0000-4000-8000-0000000000ed', null,
    '{"teleport_seen": true}'::jsonb)$$), 'ok', 'a list is sent with evidence of a teleport');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).late_status, 'arrived:not_measured',
  'a list flagged teleport does not measure the trip');
select pg_temp.fresh(901);
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now(), arrival_source = 'driver_tap'
where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'driver_tap'
where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at, flags)
values ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'arrived', 'driver_tap',
  pg_temp.uid('U-DRV'), 'c6000000-0000-4000-8000-0000000000ee', now() - interval '10 minutes', '{}'),
  ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'arrived', 'driver_tap',
  pg_temp.uid('U-DRV'), 'c6000000-0000-4000-8000-0000000000ef', now(), array['far']::public.arrival_flag[]);
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'not_measured',
  'a clean call followed by a flagged one: the last call is the arrival, so the trip is not measured');
-- A is the call's effective_ts (the device's time, never after the receipt), as for a tap: a stamp 61 s old moves it.
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001']::uuid[], 'driver_tap', 'c6000000-0000-4000-8000-0000000000f0',
    now() - interval '61 seconds')$$), 'ok', 'a list is sent with a device stamp 61 s old');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).late_status || ':' || (pg_temp.t1()).late_by_s,
  'arrived:half:840', 'A is the device stamp (effective_ts), not the receipt: 840 s late');
-- The call that arrived the trip (the latest) is the one measured, not an earlier one: two per-seat events of two
-- calls, the first 10 minutes ago (301 s late: half), the second now (901 s late: full).
select pg_temp.fresh(901);
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now(), arrival_source = 'driver_tap'
where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'driver_tap'
where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
values ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'arrived', 'driver_tap',
  pg_temp.uid('U-DRV'), 'c6000000-0000-4000-8000-0000000000e9', now() - interval '10 minutes'),
  ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'arrived', 'driver_tap',
  pg_temp.uid('U-DRV'), 'c6000000-0000-4000-8000-0000000000ea', now());
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'full',
  'the latest call measures the trip, not the first');
select is((pg_temp.b1()).late_by_s, 901, 'and the seat carries that call''s figure');
-- A trip arrived by a passenger's tap, whatever per-seat driver events it holds, is never measured (DL-12): the driver
-- listed one seat, the passenger confirmed the last, so the arrival source is passenger_tap.
select pg_temp.fresh(901);
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now(), arrival_source = 'passenger_tap'
where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'arrived', arrived_at = now(), arrival_source = 'passenger_tap'
where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
values ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'arrived', 'driver_tap',
  pg_temp.uid('U-DRV'), 'c6000000-0000-4000-8000-0000000000eb', now());
select is(private.evaluate_late('a2800000-0000-4000-8000-000000000001', now())::text, 'not_measured',
  'a trip arrived by a passenger''s tap is not measured, even with a driver''s per-seat event');
select is(pg_temp.marks(), 0, 'and carries no mark');
-- The passenger's tap on the only seat never measures (DL-12).
select pg_temp.fresh(901);
select is(pg_temp.run_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c7000000-0000-4000-8000-0000000000e7')$$), 'ok', 'the passenger confirms the only seat');
select is((pg_temp.t1()).late_status::text, 'not_measured', 'a passenger''s tap still never measures');

select * from finish();
rollback;
