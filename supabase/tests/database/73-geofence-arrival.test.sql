-- B38c part 2a, the geofence source (design 03 §3.9, §3.10, §4.7 report_arrival; 04 §6.1, §6.2, §6.3; 08 L-2).
-- report_arrival takes source 'geofence' (a to_campus trip-level call with evidence.dwell_s, behind features.live_location);
-- the server flags far, mocked, teleport and offline_late on every event (taps too); a device time received more than
-- arrival.client_ts_trust_s late is not believed (effective_ts = the receipt); the geofence's dwell_s is capped by
-- arrival.dwell_max_s; arrival_events gets late_by_s and the kind 'departed'; the answer carries late_status. now() is fixed inside the transaction, so every instant below is exact. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(69);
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

-- 1. The shape.
select has_column('public', 'arrival_events', 'late_by_s', 'arrival_events.late_by_s');
select is((select value #>> '{}' from public.app_settings where key = 'arrival.client_ts_trust_s'), '120',
  'arrival.client_ts_trust_s is 120 s');
select is((select value #>> '{}' from public.app_settings where key = 'arrival.dwell_max_s'), '120',
  'arrival.dwell_max_s is 120 s');
select lives_ok($$insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id)
  values ('a2800000-0000-4000-8000-000000000001', null, 'departed', 'driver_tap', null)$$,
  'the kind departed is accepted (04 §6.2)');
select throws_ok($$insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, late_by_s)
  values ('a2800000-0000-4000-8000-000000000001', null, 'arrived', 'driver_tap', null, -1)$$, '23514', null,
  'a negative late_by_s is refused');

-- 2. The refusals: the flag, the direction, a list, no dwell, a source that is not the driver's.
select pg_temp.fresh(300);
update public.app_settings set value = 'false'::jsonb where key = 'features.live_location';
select is(pg_temp.geo('{"dwell_s": 60}'), 'PT400:invalid_input', 'features.live_location off: the geofence is refused');
update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
    array['a3300000-0000-4000-8000-000000000001']::uuid[], 'geofence', 'c6000000-0000-4000-8000-0000000000e4', null,
    '{"dwell_s": 60}')$$), 'PT400:invalid_input', 'a geofence for one seat is refused: it is a trip-level signal');
select is(pg_temp.geo('{"dist_bucket": "le150"}'), 'PT400:invalid_input', 'no dwell_s: refused');
select is(pg_temp.geo('{"dwell_s": 60, "lat": 33.9}'), 'PT400:invalid_input', 'a coordinate key is off the whitelist');
select is((pg_temp.b1()).status::text || ':' || (pg_temp.t1()).status::text, 'confirmed:in_progress',
  'and nothing was stored by any refusal');
select is((select count(*)::int from public.arrival_events where id > (select last_event from baseline)), 0,
  'no event either');
-- 3. A clean geofence: the seat and the trip arrive by it, A is the entry, the answer carries late_status.
select pg_temp.fresh(300);
select is(pg_temp.geo('{"dist_bucket": "le150", "dwell_s": 60}'), 'ok', 'the geofence is accepted');
select is(((pg_temp.t1()).status)::text || ':' || (pg_temp.t1()).arrival_source::text, 'arrived:geofence',
  'the trip arrived by the geofence');
select is(((pg_temp.b1()).status)::text || ':' || (pg_temp.b1()).arrival_source::text, 'completed:geofence',
  'the seat completed by the geofence');
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'on_time:240',
  'A = effective_ts - dwell_s: 240 s late, on time');
select is((pg_temp.trip_ev()).source || ':' || (pg_temp.trip_ev()).late_by_s || ':' || (pg_temp.trip_ev()).evidence, 'geofence:300:{"dwell_s": 60, "dist_bucket": "le150"}',
  'the trip-level event: source, late_by_s = effective_ts - the promise, the evidence as sent');
select is(pg_temp.flags(), '', 'and no flag');
select is((select count(*)::int from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and kind = 'arrived' and source = 'geofence' and late_by_s is null), 1, 'the seat''s own event carries no late_by_s');
select is(pg_temp.result_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'geofence', 'c6000000-0000-4000-8000-0000000000e2', now(), '{"dwell_s": 60}')$$) ->> 'late_status', 'on_time',
  'a replay answers with the trip''s late_status');
select is(pg_temp.result_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'geofence', 'c6000000-0000-4000-8000-0000000000e2', now(), '{"dwell_s": 60}')$$) -> 'completed_booking_ids',
  to_jsonb(array['a3300000-0000-4000-8000-000000000001']), 'and the seat it completed');
select is(pg_temp.run_as('U-DRV', $$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'geofence', 'c6000000-0000-4000-8000-0000000000e9', now(), '{"dwell_s": 60}')$$), 'PT409:invalid_state',
  'a second geofence (another key) after a clean one is refused: not a higher priority (T-LATE-5, file 77)');

-- 4. The dwell is capped by arrival.dwell_max_s; a half-late geofence marks the driver.
select pg_temp.fresh(400);
select is(pg_temp.geo('{"dist_bucket": "le150", "dwell_s": 600}'), 'ok', 'a dwell of 600 s is accepted');
select is((pg_temp.trip_ev()).evidence ->> 'dwell_s', '120', 'and stored as the cap, 120');
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'on_time:280',
  'A = now - 120 s: 280 s late (not 600 s earlier)');
select pg_temp.fresh(700);
do $$ begin perform pg_temp.geo('{"dist_bucket": "le150", "dwell_s": 60}'); end $$;
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'half:640', 'a geofence 640 s late is half');
select is(pg_temp.marks(), 1, 'and the driver''s mark is pending');
update public.app_settings set value = '100'::jsonb where key = 'arrival.dwell_max_s';
select pg_temp.fresh(300);
do $$ begin perform pg_temp.geo('{"dist_bucket": "le150", "dwell_s": 200}'); end $$;
select is((pg_temp.trip_ev()).evidence ->> 'dwell_s', '100', 'the cap is the setting''s value');
update public.app_settings set value = '120'::jsonb where key = 'arrival.dwell_max_s';

-- 5. The flags, on a geofence and on a tap (03 §3.9); a flagged geofence counts as a tap.
select pg_temp.fresh(300);
do $$ begin perform pg_temp.geo('{"dist_bucket": "le2000", "dwell_s": 60}'); end $$;
select is(pg_temp.flags(), 'far', 'dist_bucket le2000: far');
select is((pg_temp.t1()).late_by_s, 300, 'a flagged geofence takes no dwell off: the tap level');
select pg_temp.fresh(300);
do $$ begin perform pg_temp.geo('{"dist_bucket": "gt2000", "dwell_s": 60}'); end $$;
select is(pg_temp.flags(), 'far', 'dist_bucket gt2000: far');
select pg_temp.fresh(300);
do $$ begin perform pg_temp.geo('{"mocked_seen": true, "teleport_seen": true, "dwell_s": 60}'); end $$;
select is(pg_temp.flags(), 'mocked,teleport', 'mocked_seen and teleport_seen: mocked and teleport');
select pg_temp.fresh(300);
do $$ begin perform pg_temp.geo('{"dist_bucket": "le500", "mocked_seen": false, "dwell_s": 60}'); end $$;
select is(pg_temp.flags(), '', 'le500 and mocked_seen false: no flag');
select pg_temp.fresh(300);
select is(pg_temp.tapat(interval '0', '{"dist_bucket": "gt2000", "mocked_seen": true}'), 'ok', 'a tap carrying evidence');
select is(pg_temp.flags(), 'far,mocked', 'the tap carries the flags too');
select is((select array_to_string(e.flags, ',') from public.arrival_events as e
    where e.booking_id = 'a3300000-0000-4000-8000-000000000001' and e.id > (select last_event from baseline)), 'far,mocked',
  'and so does the seat''s event');

-- 6. The device time (the backdate rule, part 1's MEDIUM): believed up to arrival.client_ts_trust_s.
select pg_temp.fresh(301);
select is(pg_temp.tapat(interval '100 seconds'), 'ok', 'a tap stamped 100 s ago');
select is((pg_temp.trip_ev()).effective_ts, now() - interval '100 seconds', 'is believed: effective_ts is the device''s time');
select is(pg_temp.flags(), '', 'and not flagged');
select pg_temp.fresh(301);
select is(pg_temp.tapat(interval '600 seconds'), 'ok', 'a tap stamped 10 min ago');
select is((pg_temp.trip_ev()).effective_ts, now(), 'is measured from the receipt, not the backdated stamp');
select is(((pg_temp.t1()).late_status)::text || ':' || (pg_temp.t1()).late_by_s, 'half:301', 'so a backdated tap cannot read on time');
select is(pg_temp.flags(), '', 'and 10 min is not offline_late');
select pg_temp.fresh(301);
select pg_temp.earlier(interval '1 hour');
select is(pg_temp.tapat(interval '31 minutes'), 'ok', 'a tap stamped 31 min ago');
select is(pg_temp.flags(), 'offline_late', 'carries offline_late');
select is((pg_temp.trip_ev()).effective_ts, now(), 'and is measured from the receipt');
select pg_temp.fresh(301);
select pg_temp.earlier(interval '1 hour');
select is(pg_temp.tapat(interval '30 minutes'), 'ok', 'a tap stamped exactly 30 min ago');
select is(pg_temp.flags(), '', 'is not offline_late (more than 30 minutes is)');
select pg_temp.fresh(301);
select pg_temp.earlier(interval '1 hour');
select is(pg_temp.tapat(interval '30 minutes 1 second'), 'ok', 'a tap stamped 30 min 1 s ago');
select is(pg_temp.flags(), 'offline_late', 'is');
select pg_temp.fresh(301);
select is(pg_temp.tapat(interval '120 seconds'), 'ok', 'a tap stamped exactly 120 s ago');
select is((pg_temp.trip_ev()).effective_ts, now() - interval '120 seconds', 'is believed (the limit is inclusive)');
select pg_temp.fresh(301);
select is(pg_temp.tapat(interval '121 seconds'), 'ok', 'a tap stamped 121 s ago');
select is((pg_temp.trip_ev()).effective_ts, now(), 'is not');
select pg_temp.fresh(301);
select is(pg_temp.tapat(interval '-10 minutes'), 'ok', 'a device time in the future');
select is((pg_temp.trip_ev()).effective_ts, now(), 'never counts past the receipt');
select pg_temp.fresh(301);
update public.app_settings set value = '1200'::jsonb where key = 'arrival.client_ts_trust_s';
select is(pg_temp.tapat(interval '600 seconds'), 'ok', 'trust 1200 s: a tap stamped 10 min ago');
select is((pg_temp.trip_ev()).effective_ts, now() - interval '600 seconds', 'is believed (the setting rules, not a literal)');
update public.app_settings set value = '120'::jsonb where key = 'arrival.client_ts_trust_s';
select pg_temp.fresh(300);
select is(pg_temp.geo('{"dist_bucket": "le150", "dwell_s": 60}', interval '600 seconds'), 'ok', 'a geofence stamped 10 min ago');
select is((pg_temp.trip_ev()).effective_ts, now(), 'is measured from the receipt too');

-- 6b. too_early reads the device time as sent: a stamp that is not believed for the lateness cannot hide an early tap.
select pg_temp.fresh(301);
select is(pg_temp.tapat(interval '18 minutes'), 'PT409:confirm_early_required',
  'a tap stamped 2 min after the departure (18 min ago) still needs the early confirmation');
select is(pg_temp.tapat(interval '18 minutes', '{"dist_bucket": "gt2000", "teleport_seen": true}', true), 'ok',
  'confirmed');
select is(pg_temp.flags(), 'too_early,far,teleport', 'it carries too_early and the evidence flags together');
select is((select array_to_string(e.flags, ',') from public.arrival_events as e
    where e.booking_id = 'a3300000-0000-4000-8000-000000000001' and e.id > (select last_event from baseline)),
  'too_early,far,teleport', 'and so does the seat''s event');
select is((pg_temp.trip_ev()).effective_ts, now(), 'and is measured from the receipt, the stamp being old');

-- 6c. The dwell cap is rounded down to a 10 s step (the evidence CHECK allows no other).
update public.app_settings set value = '125'::jsonb where key = 'arrival.dwell_max_s';
select pg_temp.fresh(300);
select is(pg_temp.geo('{"dist_bucket": "le150", "dwell_s": 600}'), 'ok', 'a cap of 125 s: the geofence is accepted');
select is((pg_temp.trip_ev()).evidence ->> 'dwell_s', '120', 'and the stored dwell is 120');
update public.app_settings set value = '120'::jsonb where key = 'arrival.dwell_max_s';

-- 7. late_by_s on the event (02 §6.10.2): the tap's effective_ts minus the promise, floored at 0.
select pg_temp.fresh(301);
do $$ begin perform pg_temp.tap(); end $$;
select is((pg_temp.trip_ev()).late_by_s, 301, 'a tap 301 s late: 301');
select pg_temp.fresh(-60);
do $$ begin perform pg_temp.tap(); end $$;
select is((pg_temp.trip_ev()).late_by_s, 0, 'a tap before the promise: floored at 0');

-- 8. A from_campus trip takes no geofence (the arrival there is a drop-off, 03 §3.9).
select pg_temp.fresh(300);
set local session_replication_role = replica;
update public.trips set direction = 'from_campus', latest_arrival_at = null
  where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(pg_temp.geo('{"dwell_s": 60}'), 'PT400:invalid_input', 'a from_campus trip takes no geofence');

select * from finish();
rollback;
