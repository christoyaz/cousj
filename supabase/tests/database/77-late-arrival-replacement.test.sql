-- B38c, T-LATE-5 (design 03 §3.10, 04 §6.3): within late.reevaluate_window (15 min) of the arrival, a higher-priority
-- source replaces A (a clean geofence over the driver's tap, the driver's evidence over a passenger's tap or the
-- auto-close); after that A is final, and a source of the same or a lower priority is refused as before. A recorded
-- lateness only rises: a replacement never lowers it, nor voids or shrinks the mark (the contest does). Set-up copied
-- from 73-geofence-arrival. now() is fixed inside the transaction. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(90);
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


-- The driver's geofence call, now: p_dwell in evidence, the device time p_ago before now (null: no device time).
create function pg_temp.geo(p_evidence jsonb, p_ago interval default interval '0') returns text
language sql as $$ select pg_temp.run_as('U-DRV', format($q$select public.report_arrival(
  'a2800000-0000-4000-8000-000000000001', null, 'geofence', 'c6000000-0000-4000-8000-0000000000e2',
  %L::timestamptz, %L::jsonb)$q$, case when p_ago is null then null else (now() - p_ago)::text end, p_evidence::text)) $$;
-- The driver's tap with a device time p_ago before now and evidence.
create function pg_temp.tapat(p_ago interval, p_evidence jsonb default '{}', p_confirm boolean default false)
returns text
language sql as $$ select pg_temp.run_as('U-DRV', format($q$select public.report_arrival(
  'a2800000-0000-4000-8000-000000000001', null, 'driver_tap', 'c6000000-0000-4000-8000-0000000000e3',
  %L::timestamptz, %L::jsonb, %L::boolean)$q$, (now() - p_ago)::text, p_evidence::text, p_confirm)) $$;
-- The trip departed p_by earlier than fresh() made it (so a stamp that old is not before the departure).
create function pg_temp.earlier(p_by interval) returns void
language plpgsql as $$ begin
  set local session_replication_role = replica;
  update public.trips set departure_at = departure_at - p_by, started_at = started_at - p_by,
    window_end_at = window_end_at - p_by where id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end $$;
create function pg_temp.trip_ev() returns public.arrival_events
language sql stable as $$ select e from public.arrival_events as e where e.trip_id = 'a2800000-0000-4000-8000-000000000001'
  and e.booking_id is null and e.kind = 'arrived' and e.id > (select last_event from baseline) order by e.id limit 1 $$;
create function pg_temp.flags() returns text
language sql stable as $$ select array_to_string((pg_temp.trip_ev()).flags, ',') $$;

-- The arrival was p_ago ago.
create function pg_temp.aged(p_ago interval) returns void
language plpgsql as $$ begin
  set local session_replication_role = replica;
  update public.trips set arrived_at = now() - p_ago where id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end $$;
create function pg_temp.figures() returns text
language sql stable as $$ select concat_ws(':', t.late_status, coalesce(t.late_by_s::text, 'null'),
  coalesce((pg_temp.b1()).late_by_s::text, 'null')) from pg_temp.t1() as t $$;
create function pg_temp.mark() returns text
language sql stable as $$ select coalesce((select r.status::text || ':' || r.minutes_late from public.reliability_events as r
  where r.kind = 'late_arrival' and r.trip_id = 'a2800000-0000-4000-8000-000000000001'), 'none') $$;
create function pg_temp.passenger() returns text
language sql as $$ select pg_temp.run_as('U-ACC', $q$select public.confirm_arrival(
  'a3300000-0000-4000-8000-000000000001', 'c6000000-0000-4000-8000-0000000000f1', null)$q$) $$;
create function pg_temp.trip_events() returns integer
language sql stable as $$ select count(*)::int from public.arrival_events where id > (select last_event from baseline)
  and booking_id is null and kind = 'arrived' $$;
update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';

-- 1. The driver's tap, then a clean geofence with an earlier A: taken and stored, the recorded lateness stays.
select pg_temp.fresh(600);
select is(pg_temp.tap(), 'ok', 'control: the tap');
select is(pg_temp.mark(), 'pending:10', 'control: half, 10 minutes');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'T-LATE-5: a geofence within 15 min is taken');
select is(pg_temp.figures(), 'half:600:600', 'but its earlier A lowers neither the trip nor the seat');
select is(pg_temp.mark(), 'pending:10', 'nor the pending mark');
select is(pg_temp.notes('U-ACC'), 1, 'and no second notice');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'a replay is accepted');
select is(pg_temp.trip_events(), 2, 'and stores nothing more');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'geofence', 'c6000000-0000-4000-8000-0000000000e9', null, '{"dwell_s": 0}')$$), 'PT409:invalid_state',
  'a second clean geofence is not a higher priority');
select is(pg_temp.tapat(interval '0'), 'PT409:invalid_state', 'nor is a tap after a geofence');

-- 2. A replacement that would come out on time does not void the pending mark.
select pg_temp.fresh(330);
select is(pg_temp.tap(), 'ok', 'control: 330 s late');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'the geofence');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:330:330 pending:6',
  'the late status, the figures and the mark stay');

-- 3. The window: 15 min exactly is inside, a second more is not.
select pg_temp.fresh(1000);
select is(pg_temp.tap(), 'ok', 'control');
select pg_temp.aged(interval '15 minutes');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'at 15 min: taken');
select pg_temp.fresh(1000);
select is(pg_temp.tap(), 'ok', 'control');
select pg_temp.aged(interval '15 minutes 1 second');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'PT409:invalid_state', 'after 15 min: A is final');
select is(pg_temp.figures() || ' ' || pg_temp.trip_events(), 'full:1000:1000 1', 'and nothing changed or was stored');

-- 4. A flagged geofence is a tap's equal: it does not replace a tap.
select pg_temp.fresh(600);
select is(pg_temp.tap(), 'ok', 'control');
select is(pg_temp.geo('{"dist_bucket": "le2000", "dwell_s": 60}'), 'PT409:invalid_state', 'a far geofence after a tap');

-- 5. The passenger's tap first: the driver's evidence measures the trip, then a clean geofence replaces it.
select pg_temp.fresh(600);
select is(pg_temp.passenger(), 'ok', 'control: the passenger taps first');
select is(pg_temp.tap(), 'ok', 'the driver''s Arrived a moment later is taken');
select is(pg_temp.figures(), 'half:600:null', 'and the late trip is measured');
select is(pg_temp.mark() || ' ' || pg_temp.notes('U-ACC'), 'none 0',
  'the seat its passenger completed stays unmeasured: no mark, no notice (as 57-late-marks has it)');
select is((pg_temp.t1()).arrival_source::text || ':' || ((pg_temp.t1()).arrived_at = now())::text,
  'passenger_tap:true', 'how and when the trip arrived is unchanged');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'then the geofence');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:600:null none', 'does not lower the figure the tap measured');
select pg_temp.fresh(600);
select is(pg_temp.passenger(), 'ok', 'control');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'a geofence straight after the passenger''s tap');
select is(pg_temp.figures(), 'half:540:null', 'measures the trip');

-- 6. After the auto-close too, from a device time the server believes.
create function pg_temp.closed() returns void
language plpgsql as $$ begin
  perform pg_temp.fresh(600);
  if private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '3 hours') <> 1 then
    raise exception 'control: not auto-closed';
  end if;
  perform pg_temp.aged(interval '1 minute');
end $$;
select pg_temp.closed();
select is(pg_temp.tapat(interval '0', '{}', true), 'ok', 'the driver''s tap within 15 min is taken');
select is((pg_temp.t1()).late_status::text, 'half', 'and measures the trip');
select is((pg_temp.b1()).late_by_s is not null and pg_temp.mark() like 'pending:%' and pg_temp.notes('U-ACC') = 1, true,
  'the seat the auto-close completed carries the figure, with the mark and one notice');
-- A tap queued offline: its time is too old to be believed, so only the receipt is left. It measures nothing.
select pg_temp.closed();
select is(pg_temp.tapat(interval '10 minutes', '{}', true), 'ok', 'a stale queued tap after the auto-close is taken');
select is(pg_temp.figures() || ' ' || pg_temp.mark() || ' ' || pg_temp.notes('U-ACC'), 'not_measured:null:null none 0',
  'but measures nothing: no late mark, no notice');
select is((pg_temp.trip_ev()).late_by_s, null::integer, 'and its event carries no lateness');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'a geofence with a believed time still replaces it');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:540:540 pending:9', 'and measures from the geofence alone');
select pg_temp.closed();
select is(pg_temp.tap(), 'ok', 'a tap with no device time after the auto-close');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'not_measured:null:null none', 'measures nothing either');

-- 7. A contested mark is staff's: its figures no longer move.
select pg_temp.fresh(600);
select is(pg_temp.tap(), 'ok', 'control');
select is(pg_temp.run_as('U-DRV', $$select public.open_contest('a3300000-0000-4000-8000-000000000001', 'late_arrival',
    'road_closure', null, 'c6000000-0000-4000-8000-0000000000c1')$$), 'ok', 'control: the driver contests');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'PT409:invalid_state', 'no replacement under a contest');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:600:600 disputed:10', 'the contested figures stay');

-- 8. Seats dropped off by list, then the geofence: the seats already measured follow.
select pg_temp.fresh(600);
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001']::uuid[], 'driver_tap', 'c6000000-0000-4000-8000-0000000000e5',
    null)$$), 'ok', 'control: the list arrives the trip');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'then the geofence');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:600:600 pending:10', 'the listed seat and the mark keep their figure');

-- 9. A from_campus trip has no A to replace.
select pg_temp.fresh(600);
set local session_replication_role = replica;
update public.trips set direction = 'from_campus', latest_arrival_at = null
  where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.passenger(), 'ok', 'control');
select is(pg_temp.tap(), 'PT409:invalid_state', 'a from_campus trip stays closed');

-- 9b. Back to a to_campus trip for what follows.
set local session_replication_role = replica;
update public.trips set direction = 'to_campus', latest_arrival_at = now()
  where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;

-- 10. A replacing geofence carries what the phone's detector sends (arrival-detector.ts): less is not taken, so a
-- hand-made call with a dwell alone replaces nothing.
select pg_temp.fresh(330);
select is(pg_temp.tap(), 'ok', 'control: 330 s late');
select is(pg_temp.geo('{"dwell_s": 600}', null), 'PT409:invalid_state', 'a dwell alone does not replace');
select is(pg_temp.geo('{"dist_bucket": "le150", "dwell_s": 60}'), 'PT409:invalid_state', 'nor without the flags seen');
select is(pg_temp.geo('{"dist_bucket": "le500", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'PT409:invalid_state', 'nor from outside the zone');
select is(split_part(pg_temp.mark(), ':', 1), 'pending', 'the mark stays');

-- 11. An arrived trip with no late status at all is not reopened by a tap.
select pg_temp.fresh(600);
select is(pg_temp.tap(), 'ok', 'control');
set local session_replication_role = replica;
update public.trips set late_status = null, late_by_s = null where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.tapat(interval '0'), 'PT409:invalid_state', 'a null late status replaces nothing');

-- 12. Six minutes late, then a minute later a geofence with valid evidence whose A is on time: nothing moves.
select pg_temp.fresh(360);
select is(pg_temp.tap(), 'ok', 'control: Arrived, 6 minutes late');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:360:360 pending:6', 'control: half, the mark pending');
select pg_temp.aged(interval '1 minute');
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 120, "mocked_seen": false, "teleport_seen": false, "live_share": true}', interval '120 seconds'), 'ok', 'the geofence is taken');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:360:360 pending:6', 'late_status, late_by_s and mark unchanged');

-- 13. A seat that left « completed » since: the mark is not voided either.
select pg_temp.fresh(600);
select is(pg_temp.tap(), 'ok', 'control');
set local session_replication_role = replica;
update public.bookings set status = 'disputed', status_before_dispute = 'completed' where id = 'a3300000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 60, "mocked_seen": false, "teleport_seen": false, "live_share": true}'), 'ok', 'the geofence');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:600:600 pending:10', 'the mark stays pending');

-- 14. Raising still works: the tap's device time (believed) read earlier than the geofence's entry.
create function pg_temp.raise_geo() returns text
language sql as $$ select pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 0, "mocked_seen": false, "teleport_seen": false, "live_share": true}') $$;
select pg_temp.fresh(350);
select is(pg_temp.tapat(interval '60 seconds'), 'ok', 'control: on time by the tap');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'on_time:290:290 none', 'control');
select is(pg_temp.raise_geo(), 'ok', 'the geofence');
select is(pg_temp.figures() || ' ' || pg_temp.mark() || ' ' || pg_temp.notes('U-ACC'), 'half:350:350 pending:6 1',
  'on time becomes half, with the mark and one notice');
select pg_temp.fresh(950);
select is(pg_temp.tapat(interval '60 seconds'), 'ok', 'control: half by the tap');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:890:890 pending:15', 'control');
select is(pg_temp.raise_geo(), 'ok', 'the geofence');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'full:950:950 pending:16', 'half becomes full, the mark follows');
select pg_temp.fresh(950);
select is(pg_temp.tap(), 'ok', 'control');
set local session_replication_role = replica; -- a recorded on-time figure, written by hand
update public.trips set late_status = 'on_time', late_by_s = 100 where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set late_by_s = 100 where id = 'a3300000-0000-4000-8000-000000000001';
delete from public.reliability_events where kind::text = 'late_arrival' and trip_id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.raise_geo(), 'ok', 'the geofence');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'full:950:950 pending:16', 'on time becomes full');

-- 15. The window's edge in the raising direction.
select pg_temp.fresh(350);
select is(pg_temp.tapat(interval '60 seconds'), 'ok', 'control');
select pg_temp.aged(interval '15 minutes');
select is(pg_temp.raise_geo(), 'ok', 'at 15:00: taken');
select is(pg_temp.figures(), 'half:350:350', 'and raises');
select pg_temp.fresh(350);
select is(pg_temp.tapat(interval '60 seconds'), 'ok', 'control');
select pg_temp.aged(interval '15 minutes 1 second');
select is(pg_temp.raise_geo(), 'PT409:invalid_state', 'at 15:01: refused');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'on_time:290:290 none', 'and nothing changed');

-- 16. A replacing geofence needs a device time the server believes (§3.9, arrival.client_ts_trust_s): without one only
-- the receipt is left, which would raise the figure of a measured trip.
create function pg_temp.raise_ago(p_ago interval) returns text
language sql as $$ select pg_temp.geo('{"dist_bucket": "le150", "acc_bucket": "le20", "dwell_s": 0, "mocked_seen": false, "teleport_seen": false, "live_share": true}', p_ago) $$;
select pg_temp.fresh(350);
select is(pg_temp.tapat(interval '60 seconds'), 'ok', 'control: on time by the tap');
select is(pg_temp.raise_ago(interval '121 seconds'), 'PT409:invalid_state', 'a stale geofence does not replace');
select is(pg_temp.figures() || ' ' || pg_temp.mark() || ' ' || pg_temp.trip_events(), 'on_time:290:290 none 1',
  'the figures stay, no mark, nothing stored');
select is(pg_temp.raise_ago(null), 'PT409:invalid_state', 'nor one with no device time');
select is(pg_temp.figures() || ' ' || pg_temp.mark() || ' ' || pg_temp.trip_events(), 'on_time:290:290 none 1',
  'the figures stay, no mark, nothing stored');
select pg_temp.fresh(400);
select is(pg_temp.tapat(interval '100 seconds'), 'ok', 'control: on time by the tap');
select is(pg_temp.figures(), 'on_time:300:300', 'control');
select is(pg_temp.raise_ago(interval '75 seconds'), 'ok', 'a geofence 75 s old still replaces');
select is(pg_temp.figures() || ' ' || pg_temp.mark(), 'half:325:325 pending:6', 'and raises the figure');
select is(pg_temp.trip_events(), 2, 'stored');

select * from finish();
rollback;
