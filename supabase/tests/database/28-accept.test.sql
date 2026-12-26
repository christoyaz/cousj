-- B33 part 2b, accept_ride_request (design 03 §1.3, §1.4, §1.7, §1.8, §3.4, §3.5, §3.7, §4.5, DL-2, DL-3, DL-18;
-- 02 §6.3.4, §6.4.3, §6.4.5; 04 §3.3.3; 09 T-RQ-2, T-RQ-5, T-ST-2..5): the driver accepts a pending request with
-- its insert quote. The checks run in the plan's order (the first failure wins; expired and unavailable commit
-- and return); the booking, the new stop and the renumbered ones, the trip's route, seats and version, the
-- request accepted and its siblings withdrawn; the push to the passenger, the trip: broadcast and the audit row.
-- Who may call it is the generated matrix (supabase/tests/rpc/accept_ride_request.test.sql); this file proves the
-- rules. Decline comes with part 2c. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(74);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs accept_ride_request as a persona, then (as the owner) the probe query, whose single jsonb value is returned
-- with the result: {"ok": result, "probe": …} or {state, message, detail}. Always rolled back unless p_keep.
create function pg_temp.accept(p_code text, p_request uuid, p_quote uuid, p_ack boolean default false,
  p_key uuid default null, p_probe text default 'select null::jsonb', p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.accept_ride_request(p_request, p_quote, p_ack, p_key);
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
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

-- The outcome in one word: the returned outcome, or the error's code and its detail's rule when it has one.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then p #>> '{ok,outcome}' else concat_ws(' ', p ->> 'message', p #>> '{detail,rule}') end
$$;

-- RQ1 with Q1, as U-DRV.
create function pg_temp.rq1(p_code text default 'U-DRV', p_quote uuid default 'a1500000-0000-4000-8000-000000000002',
  p_ack boolean default false, p_probe text default 'select null::jsonb') returns jsonb
language sql as $$
  select pg_temp.accept(p_code, 'a3100000-0000-4000-8000-000000000001', p_quote, p_ack, null, p_probe)
$$;

-- A copy of Q1 (written as the owner) with B1's stop moved p_b1 later, those shifts, and the other columns given.
create function pg_temp.q1_copy(p_b1 interval default '0', p_shifts jsonb default '[]', p_breaks boolean default false,
  p_late_by int default null, p_new_point jsonb default '[35.6176, 33.9708]', p_expired boolean default false) returns uuid
language sql as $$
  insert into private.route_quotes (trip_id, route_version, mode, subject_request_id, requested_by, inputs_hash, stops,
    route_line, distance_m, duration_s, detour_m, detour_s, campus_eta_at, breaks_promise, late_by_s, shifts, provider,
    created_at, expires_at)
  select q.trip_id, q.route_version, q.mode, q.subject_request_id, q.requested_by, repeat('4', 64),
    jsonb_set(jsonb_set(q.stops, '{2,eta_at}', to_jsonb((q.stops #>> '{2,eta_at}')::timestamptz + p_b1)), '{1,point}', p_new_point),
    q.route_line, q.distance_m, q.duration_s, q.detour_m, q.detour_s,
    q.campus_eta_at + case when p_breaks then interval '10 minutes' else interval '0' end, p_breaks, p_late_by, p_shifts,
    q.provider, case when p_expired then now() - interval '20 minutes' else now() end,
    case when p_expired then now() - interval '10 minutes' else q.expires_at end
  from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000002'
  returning id
$$;

create function pg_temp.b1_stop() returns uuid
language sql stable as $$
  select s.id from public.trip_stops as s where s.booking_id = 'a3300000-0000-4000-8000-000000000001'
$$;

-- U-REQ gets a push token, so the outbox row of a push to it can be seen.
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-REQ'), 'ExponentPushToken[fixture-u-req]', 'android', '1.0.0');

-- 1. The happy path to the campus (03 §4.5, §3.7; 04 §3.3.3): RQ1 with Q1.
create temp table ok1 as select pg_temp.rq1(p_probe => $p$
  select jsonb_build_object(
    'booking', (select jsonb_build_object('status', b.status, 'passenger', b.passenger_id = pg_temp.uid('U-REQ'),
        'driver', b.driver_id = pg_temp.uid('U-DRV'), 'request', b.ride_request_id, 'label', b.pickup_label,
        'window', b.window_start_at = t.departure_at and b.window_end_at = t.window_end_at, 'edit_seq_seen', b.edit_seq_seen,
        'offset', b.pickup_offset_s, 'leg', b.leg_duration_s, 'stop', b.pickup_stop_id = s.id,
        'snapshot', (select array_agg(k order by k) from jsonb_object_keys(b.rules_snapshot) as k))
      from public.bookings as b join public.trips as t on t.id = b.trip_id
      join public.trip_stops as s on s.booking_id = b.id
      where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
    'stops', (select string_agg(s.seq || ':' || s.kind || ':' || coalesce(s.owner_id = pg_temp.uid('U-REQ'), false)::text, ' '
        order by s.seq) from public.trip_stops as s
      where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.status <> 'removed'),
    'new_stop', (select jsonb_build_object('promised', s.promised_at = s.planned_eta_at, 'eta_offset',
        extract(epoch from s.planned_eta_at - t.departure_at)::int, 'leg', s.leg_duration_s, 'leg_m', s.leg_distance_m,
        'point', st_y(s.point::geometry) || ',' || st_x(s.point::geometry), 'label', s.label)
      from public.trip_stops as s join public.trips as t on t.id = s.trip_id
      join public.bookings as b on b.id = s.booking_id where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
    'b1', (select row(s.seq, s.promised_at = t.departure_at + interval '11 minutes')::text
      from public.trip_stops as s join public.trips as t on t.id = s.trip_id where s.id = pg_temp.b1_stop()),
    'trip', (select row(t.seats_booked, t.route_version, t.edit_seq, t.route_distance_m, t.route_duration_s,
        t.planned_arrival_at = t.departure_at + interval '24 minutes', t.route_status)::text
      from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
    'request', (select row(r.status, r.booking_id is not null, r.decided_at is not null)::text
      from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'),
    'inbox', (select jsonb_agg(jsonb_build_object('type', n.type, 'ctx', n.ctx)) from public.notifications as n
      where n.user_id = pg_temp.uid('U-REQ')),
    'outbox', (select jsonb_agg(o.generic_key) from private.notification_outbox as o where o.recipient_id = pg_temp.uid('U-REQ')),
    'broadcast', (select jsonb_agg(m.payload - 'id' order by m.inserted_at) from realtime.messages as m
      where m.topic = 'trip:a2800000-0000-4000-8000-000000000001' and m.event = 'trip.updated'),
    'audit', (select jsonb_agg(jsonb_build_object('action', a.action, 'entity', a.entity, 'diff', a.diff))
      from private.audit_log as a where a.action = 'booking.create'))
$p$) as v;
select is((select pg_temp.out(v) from ok1), 'accepted', 'U-DRV accepts RQ1 with Q1');
select is((select array_agg(k order by k) from ok1, jsonb_object_keys(v -> 'ok') as k), array['booking_id', 'outcome', 'price_locked_minor'],
  'it returns the outcome, the booking and no price before X3');
select isnt((select v #>> '{ok,booking_id}' from ok1), null, 'the booking id is returned (rolled back since)');
select is((select (v #> '{probe,booking}') - 'snapshot' from ok1), jsonb_build_object('status', 'confirmed', 'passenger', true,
    'driver', true, 'request', 'a3100000-0000-4000-8000-000000000001', 'label', 'Jounieh highway exit', 'window', true,
    'edit_seq_seen', 1, 'offset', 240, 'leg', 1200, 'stop', true),
  'the booking: confirmed, U-REQ on T1 from RQ1, its window T1''s, its offset and on-board time from the quote, its stop');
select is((select v #> '{probe,booking,snapshot}' from ok1), to_jsonb(array['cancel.driver_late_before',
    'cancel.driver_reason_max_chars', 'cancel.grace_after_accept_min', 'cancel.passenger_late_before',
    'cancel.passenger_late_fee_pct', 'contest.window', 'late.full_refund_after_s', 'late.grace_s', 'late.half_refund_pct',
    'late.reevaluate_window', 'noshow.absent_after_pickup', 'noshow.driver_report_after_pickup', 'release.t1_window',
    'release.t2_window']), 'its rules snapshot: the cancel, contest, late, no-show and release settings (03 §1.6)');
select is((select v #>> '{probe,stops}' from ok1), '0:origin:false 1:pickup:true 2:pickup:false 3:destination:false',
  'the stops renumbered: the start, U-REQ''s new pickup, B1''s, the campus');
select is((select v #> '{probe,new_stop}' from ok1), jsonb_build_object('promised', true, 'eta_offset', 240, 'leg', 240,
    'leg_m', 1500, 'point', '33.9708,35.6176', 'label', 'Jounieh highway exit'),
  'the new pickup: at the request''s point and label, promised at its ETA, with the quote''s leg');
select is((select v #>> '{probe,b1}' from ok1), '(2,t)', 'B1''s pickup moves to seq 2 and keeps its promise');
select is((select v #>> '{probe,trip}' from ok1), '(2,3,1,20900,1440,t,ready)',
  'T1: two seats booked, route version 3, the same edit_seq (no driver edit), the quote''s route and arrival');
select is((select v #>> '{probe,request}' from ok1), '(accepted,t,t)', 'RQ1 is accepted, with its booking and decision time');
select is((select v #> '{probe,inbox}' from ok1), jsonb_build_array(jsonb_build_object('type', 'request.accepted', 'ctx',
    jsonb_build_object('request_id', 'a3100000-0000-4000-8000-000000000001', 'trip_id', 'a2800000-0000-4000-8000-000000000001',
      'booking_id', (select v #>> '{ok,booking_id}' from ok1), 'campus_id', (select c.id from public.campuses as c where c.code = 'CST'),
      'direction', 'to_campus', 'departure_at', (select to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from public.trips as t
      where t.id = 'a2800000-0000-4000-8000-000000000001')))),
  'U-REQ is told: request.accepted with its ids, no coordinate');
select is((select v #> '{probe,outbox}' from ok1), '["push.trip_update"]'::jsonb, 'as a push with the generic text key');
select is((select v #> '{probe,broadcast}' from ok1), '[{"trip_id": "a2800000-0000-4000-8000-000000000001", "edit_seq": 1, "route_version": 3}]'::jsonb,
  'trip: carries trip.updated with the new route version, ids and counters only (id is realtime.send''s own)');
select is((select v #> '{probe,audit}' from ok1), jsonb_build_array(jsonb_build_object('action', 'booking.create',
    'entity', 'booking', 'diff', jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'))),
  'the audit trail: booking.create with the trip only (suggested; waits for the student, doc item 21 (i))');

-- 2. The checks, in order (the first failure wins).
select is(pg_temp.out(pg_temp.rq1('U-SUS')), 'account_inactive', 'a suspended caller');
select is(pg_temp.out(pg_temp.rq1('U-REQ')), 'not_found', 'the passenger cannot accept its own request');
select is(pg_temp.out(pg_temp.rq1('U-UNR')), 'not_found', 'nor a stranger');
select is(pg_temp.out(pg_temp.accept('U-DRV', gen_random_uuid(), 'a1500000-0000-4000-8000-000000000002')), 'not_found',
  'nor an unknown request');
-- A request that is no longer pending: invalid_state with its state (a declined copy of U-PIN on T1).
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, status, expires_at,
  decided_at)
select 'a3100000-0000-4000-8000-0000000000d1', 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'declined', t.departure_at - interval '15 minutes', now()
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is((select concat_ws(' ', r ->> 'message', r #>> '{detail,state}') from (select pg_temp.accept('U-DRV',
    'a3100000-0000-4000-8000-0000000000d1', 'a1500000-0000-4000-8000-000000000002') as r) as x),
  'invalid_state declined', 'a declined request: invalid_state, naming its state');
-- Expired: the expiry is committed and returned (T-RQ-5), and the passenger is told.
update public.ride_requests set expires_at = now() - interval '1 minute' where id = 'a3100000-0000-4000-8000-000000000001';
select is((select row(pg_temp.out(r), r #>> '{probe,status}', r #>> '{probe,reason}', r #>> '{probe,told}', r #>> '{probe,bookings}')::text
  from (select pg_temp.rq1(p_probe => $p$select jsonb_build_object('status', r.status, 'reason', r.closed_reason,
      'told', (select count(*) from public.notifications as n where n.user_id = r.passenger_id and n.type = 'request.expired'),
      'bookings', (select count(*) from public.bookings as b where b.ride_request_id = r.id))
    from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'$p$) as r) as x),
  '(expired,expired,expiry,1,0)', 'past its expiry: the request expires, U-REQ is told, no booking; returned, not raised');
update public.ride_requests set expires_at = (select t.departure_at - interval '15 minutes' from public.trips as t
  where t.id = 'a2800000-0000-4000-8000-000000000001') where id = 'a3100000-0000-4000-8000-000000000001';
-- Unavailable: the passenger is no longer active, or a block separates the two (cancelled, nobody told).
create function pg_temp.unavailable() returns text
language sql as $$
  select row(pg_temp.out(r), r #>> '{probe,status}', r #>> '{probe,reason}', r #>> '{probe,told}')::text
  from (select pg_temp.rq1(p_probe => $p$select jsonb_build_object('status', r.status, 'reason', r.closed_reason,
      'told', (select count(*) from public.notifications as n where n.user_id = r.passenger_id))
    from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'$p$) as r) as x
$$;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-REQ');
select is(pg_temp.unavailable(), '(unavailable,cancelled,party_inactive,0)', 'a suspended passenger: cancelled, unavailable');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-REQ');
-- A block either way: not_found, as every read of the request answers across a block (03 §1.3: never reveal a block;
-- review of part 2c), and the request is left as it was (the first call is kept), so a retry is not_found too, never
-- invalid_state. The cancel
-- of a request a new block separates is the block's own (03 RQ-6), not the accept's: a refusal commits nothing.
-- The calls and the reads are separate statements: a read in the calls' own statement would see the rows as they
-- were before the calls (its snapshot), and miss a cancel or a notice.
create function pg_temp.blocked() returns text
language plpgsql as $$
declare
  v_first text;
  v_retry text;
begin
  v_first := pg_temp.out(pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-000000000001',
    'a1500000-0000-4000-8000-000000000002', p_keep => true));
  v_retry := pg_temp.out(pg_temp.rq1());
  return concat_ws(' ', v_first, v_retry,
    (select r.status::text || coalesce('/' || r.closed_reason, '') from public.ride_requests as r
     where r.id = 'a3100000-0000-4000-8000-000000000001'),
    (select count(*)::text from public.notifications as n where n.user_id = pg_temp.uid('U-REQ')));
end;
$$;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'));
select is(pg_temp.blocked(), 'not_found not_found pending 0',
  'the passenger blocked the driver: not_found, and again on a retry; the request untouched, nobody told');
delete from public.blocks where blocker_id = pg_temp.uid('U-REQ');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'));
select is(pg_temp.blocked(), 'not_found not_found pending 0', 'the driver blocked the passenger: the same');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV') and blocked_id = pg_temp.uid('U-REQ');
-- An invite (kind invite, B32's) on T1: the driver is not its counterpart, so it is not_found (review round 1: it
-- replaces a test that repeated "an unknown request"). Without the kind rule it would reach the quote check.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, passenger_request_id, pickup_point,
  pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000e2', 'invite', t.id, pg_temp.uid('U-INV'), t.driver_id,
  'a3200000-0000-4000-8000-000000000001', 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000e2', 'a1500000-0000-4000-8000-000000000002')),
  'not_found', 'an invite on its trip: the driver accepts no invite (its passenger does, with B32)');
delete from public.ride_requests where id = 'a3100000-0000-4000-8000-0000000000e2';
-- The trip, its seats, the passenger's other plans (DL-18), the quote, the promise.
update public.trips set seats_booked = 3 where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.rq1()), 'seat_unavailable', 'a full trip: seat_unavailable (the request stays pending)');
update public.trips set seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000001';
-- U-REQ already has a seat the same day in the same direction, at another campus and another hour (DL-18).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select 'a2800000-0000-4000-8000-0000000000c1', t.occurrence_date, pg_temp.uid('U-PIN'), c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', t.departure_at + interval '6 hours', t.departure_at + interval '6 hours 40 minutes',
  t.departure_at + interval '7 hours 10 minutes', 3
from public.trips as t, public.campuses as c where t.id = 'a2800000-0000-4000-8000-000000000001' and c.code = 'CSM';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000c1', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'confirmed', 'Kaslik', t.departure_at,
  t.window_end_at, 1 from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000c1';
select is(pg_temp.out(pg_temp.rq1()), 'booking_conflict', 'a booking the same day and direction: booking_conflict (DL-18)');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = 'a3300000-0000-4000-8000-0000000000c1';
-- U-REQ drives a trip whose window meets T1's.
insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select t.occurrence_date, pg_temp.uid('U-REQ'), t.campus_id, 'from_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
  t.departure_at + interval '10 minutes', null, t.departure_at + interval '50 minutes', 3
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.rq1()), 'booking_conflict', 'a trip U-REQ drives that meets T1: booking_conflict');
delete from public.trips where driver_id = pg_temp.uid('U-REQ');
-- A seat whose window copy meets T1's while its trip no longer does (the trip was moved after the seat was taken;
-- 02 §6.4.5 keeps the copy): the checks read the live trip, so only the bookings exclusion sees it, and its 23P01
-- is booking_conflict (03 §1.3; round 2: the mapping without a race). U-REQ's seat home that day, now at 10:00.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select 'a2800000-0000-4000-8000-0000000000c2', t.occurrence_date, pg_temp.uid('U-PIN'), t.campus_id, 'from_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', t.departure_at + interval '150 minutes', null,
  t.departure_at + interval '190 minutes', 3
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
select 'a2800000-0000-4000-8000-0000000000c2', pg_temp.uid('U-REQ'), pg_temp.uid('U-PIN'), 'confirmed', 'Kaslik',
  t.departure_at + interval '40 minutes', t.departure_at + interval '80 minutes', 1
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.rq1()), 'booking_conflict',
  'a seat whose window copy meets T1 though its moved trip does not: booking_conflict through the exclusion');
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-0000000000c2';
delete from public.trips where id = 'a2800000-0000-4000-8000-0000000000c2';
select is(pg_temp.out(pg_temp.rq1(p_quote => 'a1500000-0000-4000-8000-000000000001')), 'invalid_input quote_unknown',
  'a publish quote: quote_unknown');
select is(pg_temp.out(pg_temp.rq1(p_quote => pg_temp.q1_copy(p_new_point => '[35.6177, 33.9708]'))), 'invalid_input quote_mismatch',
  'a new stop 9 m from the request''s point: quote_mismatch');
select is(pg_temp.out(pg_temp.rq1(p_quote => pg_temp.q1_copy(p_expired => true))), 'quote_expired', 'an expired quote');
update public.trips set route_version = 3 where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.rq1()), 'route_changed', 'the route changed since the quote: route_changed');
update public.trips set route_version = 2 where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.rq1()), 'invalid_state', 'a trip no longer scheduled: invalid_state');
select is(pg_temp.out(pg_temp.rq1(p_quote => 'a1500000-0000-4000-8000-000000000001')), 'invalid_state',
  'the trip state is checked before the quote: a publish quote on it is invalid_state, not quote_unknown');
-- (boarding is final for this transaction's T1: the remaining cases use a fresh trip; see 3.)

-- 3. A fresh trip of U-DRV to CST in three days, with RQ2 of U-UNR and its quote: the late risk (T-ST-2, T-ST-3),
-- the shifts of an existing pickup (T-ST-4, T-ST-5, DL-2, DL-3), idempotency and the siblings (T-RQ-2).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, route_line, route_version)
select 'a2800000-0000-4000-8000-0000000000f3', d.day, pg_temp.uid('U-DRV'), c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)',
  'Kaslik', (d.day + time '07:30') at time zone 'Asia/Beirut', (d.day + time '07:55') at time zone 'Asia/Beirut',
  (d.day + time '07:52') at time zone 'Asia/Beirut', (d.day + time '08:25') at time zone 'Asia/Beirut', 3, 1,
  st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326), c.location::geometry)::geography, 2
from (select (now() at time zone 'Asia/Beirut')::date + 3 as day) as d, public.campuses as c where c.code = 'CST';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000f3', t.id, pg_temp.uid('U-ACC'), t.driver_id, 'confirmed', 'Zouk Mosbeh roundabout',
  t.departure_at, t.window_end_at, 1 from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f3';
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s)
select t.id, v.seq, v.kind::public.stop_kind, v.owner, v.booking, v.point::geography, v.label, t.departure_at + v.eta,
  case when v.kind = 'pickup' then t.departure_at + v.eta end, v.leg_m, v.leg_s
from public.trips as t, (values
  (0, 'origin', pg_temp.uid('U-DRV'), null::uuid, 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', interval '0', null::int, null::int),
  (1, 'pickup', pg_temp.uid('U-ACC'), 'a3300000-0000-4000-8000-0000000000f3'::uuid, 'SRID=4326;POINT(35.6106 33.9532)',
   'Zouk Mosbeh roundabout', interval '11 minutes', 3600, 660),
  (2, 'destination', null::uuid, null::uuid, 'SRID=4326;POINT(35.5635492 33.8653638)', 'CST Mar Roukoz', interval '22 minutes', 16700, 660))
  as v (seq, kind, owner, booking, point, label, eta, leg_m, leg_s)
where t.id = 'a2800000-0000-4000-8000-0000000000f3';
update public.bookings set pickup_stop_id = (select s.id from public.trip_stops as s where s.booking_id = 'a3300000-0000-4000-8000-0000000000f3')
where id = 'a3300000-0000-4000-8000-0000000000f3';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000f3', 'request', t.id, pg_temp.uid('U-UNR'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f3';
-- RQ2's quote: the start, U-UNR's pickup, U-ACC's moved p_b1 later with p_shift listed, the campus.
create function pg_temp.q2(p_b1 interval default '0', p_shift int default null, p_breaks boolean default false,
  p_direct int default null, p_provider text default 'osrm') returns uuid
language sql as $$
  select (svc.store_route_quote(jsonb_build_object(
    'mode', 'insert', 'trip_id', t.id, 'route_version', t.route_version, 'subject_request_id', 'a3100000-0000-4000-8000-0000000000f3',
    'requested_by', t.driver_id, 'inputs_hash', repeat('5', 64),
    'stops', jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id, 'point', '[35.6267, 33.9817]'::jsonb, 'label', 'Kaslik',
        'eta_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      jsonb_build_object('seq', 1, 'kind', 'pickup', 'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Jounieh highway exit',
        'eta_at', to_char((t.departure_at + interval '4 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'leg_distance_m', 1500, 'leg_duration_s', 240),
      jsonb_build_object('seq', 2, 'kind', 'pickup', 'stop_id', b.id, 'point', '[35.6106, 33.9532]'::jsonb,
        'label', 'Zouk Mosbeh roundabout', 'eta_at', to_char((t.departure_at + interval '11 minutes' + p_b1) at time zone 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'promised_at', to_char(b.promised_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'leg_distance_m', 2100, 'leg_duration_s', 660),
      jsonb_build_object('seq', 3, 'kind', 'destination', 'stop_id', d.id, 'point', '[35.5635492, 33.8653638]'::jsonb,
        'label', 'CST Mar Roukoz', 'eta_at', to_char((t.departure_at + interval '24 minutes' + p_b1) at time zone 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'leg_distance_m', 16700, 'leg_duration_s', 540)),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates', '[[35.6267, 33.9817], [35.5635492, 33.8653638]]'::jsonb),
    'distance_m', 20900, 'duration_s', 1440, 'detour_m', 600, 'detour_s', 120,
    'campus_eta_at', to_char((t.departure_at + interval '24 minutes' + p_b1 + case when p_breaks then interval '30 minutes'
      else interval '0' end) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'breaks_promise', p_breaks,
    'late_by_s', case when p_breaks then 300 end,
    'shifts', case when p_shift is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('stop_id', b.id, 'shift_s', p_shift)) end,
    'direct_distance_m', p_direct, 'provider', p_provider)) ->> 'quote_id')::uuid
  from public.trips as t
  join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
  join public.trip_stops as b on b.trip_id = t.id and b.kind = 'pickup' and b.status = 'pending'
  join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
  where t.id = 'a2800000-0000-4000-8000-0000000000f3'
$$;
create function pg_temp.rq2(p_quote uuid, p_ack boolean default false, p_key uuid default null, p_keep boolean default false,
  p_probe text default 'select null::jsonb') returns jsonb
language sql as $$
  select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000f3', p_quote, p_ack, p_key, p_probe, p_keep)
$$;
-- The probe of U-ACC's pickup and booking on that trip after an accept.
create function pg_temp.acc_probe() returns text
language sql immutable as $$
  select $p$select jsonb_build_object('promise', extract(epoch from s.promised_at - t.departure_at)::int,
    'eta', extract(epoch from s.planned_eta_at - t.departure_at)::int,
    'free_until', b.free_cancel_until is not distinct from t.departure_at,
    'told', (select count(*) from public.notifications as n where n.user_id = b.passenger_id and n.type = 'trip.route_changed'))
  from public.trip_stops as s join public.bookings as b on b.id = s.booking_id join public.trips as t on t.id = s.trip_id
  where b.id = 'a3300000-0000-4000-8000-0000000000f3'$p$
$$;
select is(pg_temp.out(pg_temp.rq2(pg_temp.q2(p_breaks => true))), 'late_risk_not_acknowledged',
  'a quote that breaks the promise, not acknowledged: late_risk_not_acknowledged (T-ST-2)');
-- The detail's three values (review round 1: the campus ETA and the promise are compared, not dropped): the quote's
-- campus ETA (departure + 24 + 30 min), the trip's latest arrival, and the quote's late_by_s.
select is((select case when jsonb_typeof(r -> 'detail') = 'object' then row(
      (r #>> '{detail,campus_eta_at}')::timestamptz = t.departure_at + interval '54 minutes',
      (r #>> '{detail,latest_arrival_at}')::timestamptz = t.latest_arrival_at,
      r #>> '{detail,late_by_s}', (select count(*) from jsonb_object_keys(r -> 'detail')))::text end
    from (select pg_temp.rq2(pg_temp.q2(p_breaks => true)) as r) as x, public.trips as t
    where t.id = 'a2800000-0000-4000-8000-0000000000f3'),
  '(t,t,300,3)', 'with the campus ETA, the promise and how late, nothing else (03 §1.3, §3.7)');
select is(pg_temp.out(pg_temp.rq2(pg_temp.q2(p_breaks => true), true)), 'accepted', 'acknowledged, it is accepted (T-ST-3)');
-- B72 (04 §3.3.4, §8.1): the new seat keeps the passenger's own pin ↔ campus distance, never an estimate (04 §3.7).
select is(pg_temp.rq2(pg_temp.q2(p_direct => 20300), p_probe => $$select to_jsonb(b.direct_distance_m) from public.bookings as b
    where b.ride_request_id = 'a3100000-0000-4000-8000-0000000000f3'$$) -> 'probe', '20300'::jsonb,
  'the booking keeps the quote''s direct distance');
select is(pg_temp.rq2(pg_temp.q2(p_direct => 20300, p_provider => 'fallback'), p_probe => $$select to_jsonb(b.direct_distance_m is null)
    from public.bookings as b where b.ride_request_id = 'a3100000-0000-4000-8000-0000000000f3'$$) -> 'probe', 'true'::jsonb,
  'an estimated distance is not kept');
select is(pg_temp.rq2(pg_temp.q2(interval '301 seconds', 301), p_probe => pg_temp.acc_probe()) -> 'probe',
  '{"promise": 961, "eta": 961, "free_until": true, "told": 1}'::jsonb,
  'U-ACC''s pickup 301 s later: promised later, a free cancel until departure, told trip.route_changed (T-ST-4, DL-3)');
select is(pg_temp.rq2(pg_temp.q2(interval '300 seconds', 300), p_probe => pg_temp.acc_probe()) -> 'probe',
  '{"promise": 660, "eta": 960, "free_until": false, "told": 0}'::jsonb,
  '300 s later: the ETA moves, the promise and the cancel rule do not, nobody told (T-ST-5)');
select is(pg_temp.rq2(pg_temp.q2(interval '-120 seconds', -120), p_probe => pg_temp.acc_probe()) -> 'probe',
  '{"promise": 660, "eta": 540, "free_until": false, "told": 0}'::jsonb, 'an earlier ETA never moves the promise earlier (DL-2)');
-- 4. Siblings (03 RQ-4, DL-18; T-RQ-2): U-UNR's other pending requests the same Beirut day in the same direction,
-- at any campus, are withdrawn with an in-app notice to their drivers; another day's is untouched. Written before
-- the kept accept below, which is the one that withdraws them.
create temp table sib as
  select 'a2800000-0000-4000-8000-0000000000f4'::uuid as same_day, 'a2800000-0000-4000-8000-0000000000f5'::uuid as other_day;
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select v.id, (v.dep at time zone 'Asia/Beirut')::date, pg_temp.uid('U-PIN'), c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
  v.dep, v.dep + interval '30 minutes', v.dep + interval '60 minutes', 3
from (values ('a2800000-0000-4000-8000-0000000000f4'::uuid, (select departure_at + interval '5 hours' from public.trips
         where id = 'a2800000-0000-4000-8000-0000000000f3')),
             ('a2800000-0000-4000-8000-0000000000f5'::uuid, (select departure_at + interval '1 day' from public.trips
         where id = 'a2800000-0000-4000-8000-0000000000f3'))) as v (id, dep),
  public.campuses as c where c.code = 'CSM';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select v.rid, 'request', t.id, pg_temp.uid('U-UNR'), t.driver_id, 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit',
  t.departure_at - interval '15 minutes'
from (values ('a3100000-0000-4000-8000-0000000000f4'::uuid, 'a2800000-0000-4000-8000-0000000000f4'::uuid),
             ('a3100000-0000-4000-8000-0000000000f5'::uuid, 'a2800000-0000-4000-8000-0000000000f5'::uuid)) as v (rid, tid)
join public.trips as t on t.id = v.tid;
-- Not siblings (review round 1): U-PAST's request on the same day's CSM trip (another passenger), and U-UNR's on U-PIN's
-- from-campus trip that day (the other direction).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select 'a2800000-0000-4000-8000-0000000000b5', (dep at time zone 'Asia/Beirut')::date, pg_temp.uid('U-PIN'), c.id, 'from_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', dep, null, dep + interval '60 minutes', 3
from (select departure_at + interval '8 hours' as dep from public.trips where id = 'a2800000-0000-4000-8000-0000000000f3') as d,
  public.campuses as c where c.code = 'CSM';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select v.rid, 'request', t.id, pg_temp.uid(v.code), t.driver_id, 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit',
  t.departure_at - interval '15 minutes'
from (values ('a3100000-0000-4000-8000-0000000000b4'::uuid, 'a2800000-0000-4000-8000-0000000000f4'::uuid, 'U-PAST'),
             ('a3100000-0000-4000-8000-0000000000b5'::uuid, 'a2800000-0000-4000-8000-0000000000b5'::uuid, 'U-UNR')) as v (rid, tid, code)
join public.trips as t on t.id = v.tid;

-- Idempotency (03 §1.4): a replay returns the stored response and does nothing else; the key with other
-- arguments is refused. The replay is kept (review round 1), so what it did is seen.
create temp table q2k as select pg_temp.q2() as id;
create temp table k1 as select pg_temp.rq2((select id from q2k), p_key => 'c3300000-0000-4000-8000-000000000001', p_keep => true) as v;
select is((select pg_temp.out(v) from k1), 'accepted', 'accepted with a key (kept)');
create temp table k2 as select pg_temp.rq2((select id from q2k), p_key => 'c3300000-0000-4000-8000-000000000001', p_keep => true,
  p_probe => $p$select jsonb_build_object(
    'bookings', (select count(*) from public.bookings as b where b.ride_request_id = 'a3100000-0000-4000-8000-0000000000f3'),
    'notices', (select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-UNR') and n.type = 'request.accepted'))$p$) as v;
select is((select coalesce(v -> 'ok', '"none"') from k2), (select v -> 'ok' from k1), 'the replay returns the same response');
select is((select v -> 'probe' from k2), '{"bookings": 1, "notices": 1}'::jsonb, 'and, kept, leaves one booking and one notice');
select is(pg_temp.out(pg_temp.rq2((select id from q2k), true, 'c3300000-0000-4000-8000-000000000001')), 'idempotency_key_reused',
  'the key with other arguments: idempotency_key_reused');
-- The siblings written in 4, after the kept accept.
select is((select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000f3', null, false, null, 'select null::jsonb') ->> 'message'),
  'invalid_state', '(the kept accept above already accepted RQ2)');
select is((select string_agg(r.id::text || ' ' || r.status || ' ' || coalesce(r.closed_reason, '-'), ', ' order by r.id)
    from public.ride_requests as r where r.id in ('a3100000-0000-4000-8000-0000000000f4', 'a3100000-0000-4000-8000-0000000000f5')),
  'a3100000-0000-4000-8000-0000000000f4 withdrawn sibling_accepted, a3100000-0000-4000-8000-0000000000f5 pending -',
  'the same day''s request at CSM is withdrawn (sibling_accepted); the next day''s stays pending');
select is((select string_agg(r.id::text || ' ' || r.status, ', ' order by r.id) from public.ride_requests as r
    where r.id in ('a3100000-0000-4000-8000-0000000000b4', 'a3100000-0000-4000-8000-0000000000b5')),
  'a3100000-0000-4000-8000-0000000000b4 pending, a3100000-0000-4000-8000-0000000000b5 pending',
  'another passenger''s request that day and U-UNR''s the other way stay pending (not siblings)');
select is((select string_agg(n.type, ',') from public.notifications as n where n.user_id = pg_temp.uid('U-PIN')),
  'request.auto_withdrawn', 'its driver, U-PIN, is told in-app');
select is((select count(*)::int from private.notification_outbox as o where o.recipient_id = pg_temp.uid('U-PIN')), 0,
  'with no push (03 §3.20: request.auto_withdrawn is in-app)');

-- The route line after an accept runs through the new rider's exact pickup (08 V-4, V-9). Until the student answers
-- doc item 19 (f), a requester reads no line, neither through get_trip nor from the trips table (interim, fail
-- closed; review round 1); the driver still gets it through get_trip. U-PIN asks for a seat on that trip.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000b6', 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f3';
-- One statement as a persona: its single value as text ('<null>' for null), or its SQLSTATE. Always rolled back.
create function pg_temp.as_text(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0098', message = 'undo', detail = coalesce(v, '<null>');
  exception
    when sqlstate 'P0098' then
      get stacked diagnostics v = pg_exception_detail;
    when others then
      get stacked diagnostics v = returned_sqlstate;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
select is(pg_temp.as_text('U-PIN', $s$select (public.get_trip('a2800000-0000-4000-8000-0000000000f3') ->> 'relation') || ' '
    || coalesce(public.get_trip('a2800000-0000-4000-8000-0000000000f3') ->> 'route', 'no route')$s$),
  'requester no route', 'a requester gets no route line through get_trip (waits for the student, doc item 19 (f))');
select is(pg_temp.as_text('U-PIN', $s$select count(t.route_line)::text from public.trips as t
    where t.id = 'a2800000-0000-4000-8000-0000000000f3'$s$), '42501', 'nor from the trips table: the column is not granted');
select is(pg_temp.as_text('U-PIN', $s$select count(t.departure_at)::text from public.trips as t
    where t.id = 'a2800000-0000-4000-8000-0000000000f3'$s$), '1', 'the trip''s other columns stay readable to it');
select is(pg_temp.as_text('U-DRV', $s$select public.get_trip('a2800000-0000-4000-8000-0000000000f3') ->> 'route'$s$),
  (select coalesce(st_asencodedpolyline(t.route_line::geometry, 5), 'no line in the fixture')
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f3'),
  'the driver still gets the route through get_trip');
-- Through search_trips (B33 part 2d, doc item 19 (f)): after an accept a searcher gets the line only outside every
-- stop circle, and every number of the row measured on that cut line (21-search-trips proves the numbers), so
-- probing pins cannot trace it through a rider's pickup. A searcher is never the driver (E8), who reads the whole
-- line through get_trip. pg_temp.cut(trip, lat, lng, time): U-PAST's search, as 'not found', 'found, outside every
-- circle' or 'found, inside a circle'. U-PAST, linked to nothing on T3, searches CST on T3's day by its 07:55 promise
-- from the point halfway along the line. A trip with no rider's stop (T2) keeps its whole line, one part.
create function pg_temp.cut(p_trip uuid, p_lat double precision, p_lng double precision, p_time text) returns text
language plpgsql as $$
declare
  v_row jsonb;
  v_line geography;
  v_inside boolean;
begin
  select x into v_row
  from public.trips as t,
    jsonb_array_elements(pg_temp.as_text('U-PAST', format('select public.search_trips(%L, %L, %L, %L, %L, %L, 20)::text',
      t.direction, t.campus_id, p_lat, p_lng, (t.departure_at at time zone 'Asia/Beirut')::date, p_time))::jsonb) as r (x)
  where t.id = p_trip and r.x ->> 'trip_id' = p_trip::text;
  if v_row is null then
    return 'not found';
  end if;
  select st_collect(st_linefromencodedpolyline(e.x, 5))::geography into v_line
  from jsonb_array_elements_text(v_row -> 'route_parts') as e (x);
  select bool_or(st_distance(v_line, st_setsrid(st_makepoint((a.x #>> '{centre,lng}')::float8,
      (a.x #>> '{centre,lat}')::float8), 4326)::geography) < (a.x ->> 'radius_m')::float8) into v_inside
  from jsonb_array_elements(private.stop_view(p_trip, 'area')) as a (x);
  return case when v_line is null then 'found, no line' when v_inside is null then 'found, no circle'
    when v_inside then 'found, inside a circle' else 'found, outside every circle' end;
end;
$$;
select is(pg_temp.cut('a2800000-0000-4000-8000-0000000000f3', 33.92353, 35.59512, '07:55'), 'found, outside every circle',
  'after an accept, a searcher finds the trip with its line only outside the rider''s circle (19 (f))');
select is(pg_temp.as_text('U-PAST', format($s$select coalesce((select 'found, ' || coalesce((select string_agg(e, ' ' order by o) from jsonb_array_elements_text(x -> 'route_parts')
      with ordinality as p (e, o)), 'no route')
    from jsonb_array_elements(public.search_trips('to_campus', %L, %L, %L, %L, '08:00', 20)) as x
    where x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000002'), 'not found')$s$,
    c.id, st_y(m.p), st_x(m.p), (t.departure_at at time zone 'Asia/Beirut')::date)),
  'found, ' || st_asencodedpolyline(t.route_line::geometry, 5),
  'a trip whose line is the one its driver published, version 1 with no rider''s stop, keeps its line in search')
from public.trips as t join public.campuses as c on c.id = t.campus_id
cross join lateral (select st_lineinterpolatepoint(t.route_line::geometry, 0.5) as p) as m
where t.id = 'a2800000-0000-4000-8000-000000000002';
-- U-PAST's search for p_trip's campus and direction on its Beirut day by p_time, from (p_lat, p_lng): 'found, ' and
-- the row's route (or 'no route'), or 'not found'.
create function pg_temp.searched(p_trip uuid, p_lat double precision, p_lng double precision, p_time text) returns text
language sql as $$
  select pg_temp.as_text('U-PAST', format($s$select coalesce((select 'found, ' || coalesce((select string_agg(e, ' ' order by o) from jsonb_array_elements_text(x -> 'route_parts')
      with ordinality as p (e, o)), 'no route')
      from jsonb_array_elements(public.search_trips(%L, %L, %L, %L, %L, %L, 20)) as x
      where x ->> 'trip_id' = %L), 'not found')$s$,
    t.direction, t.campus_id, p_lat, p_lng, (t.departure_at at time zone 'Asia/Beirut')::date, p_time, t.id))
  from public.trips as t where t.id = p_trip
$$;
-- T9, U-DRV's trip from the Kaslik corner to CST in four days on the straight line, version 1. U-REQ asks to be
-- picked up at a corner 3.5 km off that line, and U-DRV accepts with a quote whose line runs through it: the spur.
-- Before the accept U-PAST finds T9 from the point halfway along the line, with its line; after it, neither from that
-- point nor from one beside the spur, 1.5 km from the new line and 5 km from the old one. The driver still reads
-- the new line through get_trip. U-PIN, a pending requester on T9 waiting at that halfway point, gets an estimated
-- pickup through get_trip before the accept, and none after it: measured on the new line, the estimate would move
-- with the spur, so creating, reading and withdrawing requests could trace the line toward U-REQ's pickup.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s,
  route_version)
select 'a2800000-0000-4000-8000-0000000000a9', d.day, pg_temp.uid('U-DRV'), c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', (d.day + time '07:30') at time zone 'Asia/Beirut',
  (d.day + time '07:55') at time zone 'Asia/Beirut', (d.day + time '07:52') at time zone 'Asia/Beirut',
  (d.day + time '08:25') at time zone 'Asia/Beirut', 3,
  st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326), c.location::geometry)::geography, 20300, 1320, 1
from (select (now() at time zone 'Asia/Beirut')::date + 4 as day) as d, public.campuses as c where c.code = 'CST';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000a9'
union all
select t.id, 1, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = 'a2800000-0000-4000-8000-0000000000a9';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000a9', 'request', t.id, pg_temp.uid('U-REQ'), t.driver_id,
  'SRID=4326;POINT(35.65176 33.95125)', 'Harissa road junction', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000a9';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000aa', 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id,
  'SRID=4326;POINT(35.59512 33.92353)', 'Halfway corner', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000a9';
-- U-PIN's view of T9 through get_trip: whether its estimated pickup is a time inside the trip, the route, the relation.
create function pg_temp.requester_eta() returns text
language sql as $$
  select pg_temp.as_text('U-PIN', $s$select concat_ws(', ', case
      when j ->> 'est_pickup_eta_at' is null then 'no estimated pickup'
      when (j ->> 'est_pickup_eta_at')::timestamptz between (j ->> 'departure_at')::timestamptz
        and (j ->> 'latest_arrival_at')::timestamptz then 'an estimated pickup inside the trip'
      else 'an estimated pickup outside the trip' end, coalesce(j ->> 'route', 'no route'), j ->> 'relation')
    from (select public.get_trip('a2800000-0000-4000-8000-0000000000a9') as j) as x$s$)
$$;
select is(pg_temp.requester_eta(), 'an estimated pickup inside the trip, no route, requester',
  'before the accept, U-PIN, a pending requester on T9, reads its estimated pickup on the published line');
select is(pg_temp.searched('a2800000-0000-4000-8000-0000000000a9', 33.92353, 35.59512, '07:55'),
  (select 'found, ' || st_asencodedpolyline(t.route_line::geometry, 5) from public.trips as t
   where t.id = 'a2800000-0000-4000-8000-0000000000a9'),
  'before the accept, U-PAST finds T9 from halfway along its line, with the line its driver published');
create temp table q9 as
  select (svc.store_route_quote(jsonb_build_object(
    'mode', 'insert', 'trip_id', t.id, 'route_version', t.route_version, 'subject_request_id', 'a3100000-0000-4000-8000-0000000000a9',
    'requested_by', t.driver_id, 'inputs_hash', repeat('9', 64),
    'stops', jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id, 'point', '[35.6267, 33.9817]'::jsonb, 'label', 'Kaslik',
        'eta_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      jsonb_build_object('seq', 1, 'kind', 'pickup', 'point', '[35.65176, 33.95125]'::jsonb, 'label', 'Harissa road junction',
        'eta_at', to_char((t.departure_at + interval '8 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'leg_distance_m', 5000, 'leg_duration_s', 480),
      jsonb_build_object('seq', 2, 'kind', 'destination', 'stop_id', d.id, 'point', '[35.5635492, 33.8653638]'::jsonb,
        'label', 'CST Mar Roukoz', 'eta_at', to_char((t.departure_at + interval '24 minutes') at time zone 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'leg_distance_m', 17000, 'leg_duration_s', 960)),
    'route_line', jsonb_build_object('type', 'LineString',
      'coordinates', '[[35.6267, 33.9817], [35.65176, 33.95125], [35.5635492, 33.8653638]]'::jsonb),
    'distance_m', 22000, 'duration_s', 1440, 'detour_m', 1700, 'detour_s', 120,
    'campus_eta_at', to_char((t.departure_at + interval '24 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'breaks_promise', false, 'shifts', '[]'::jsonb, 'provider', 'osrm')) ->> 'quote_id')::uuid as id
  from public.trips as t
  join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
  join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
  where t.id = 'a2800000-0000-4000-8000-0000000000a9';
select is(pg_temp.out(pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000a9', (select id from q9), p_keep => true)),
  'accepted', '(U-DRV accepts U-REQ''s request on T9 with the spur''s quote, kept)');
select is(pg_temp.cut('a2800000-0000-4000-8000-0000000000a9', 33.94568, 35.66656, '07:55'), 'found, outside every circle',
  'after it, a searcher beside the new spur finds T9, its line cut inside U-REQ''s circle (19 (f))');
select is(pg_temp.cut('a2800000-0000-4000-8000-0000000000a9', 33.92353, 35.59512, '07:55'), 'found, outside every circle',
  'and one halfway along the line its driver published, on the same cut line');
select is(pg_temp.as_text('U-DRV', $s$select public.get_trip('a2800000-0000-4000-8000-0000000000a9') ->> 'route'$s$),
  (select st_asencodedpolyline(q.route_line::geometry, 5) from private.route_quotes as q where q.id = (select id from q9)),
  'the driver still reads T9''s new line, through the spur, with get_trip');
select is(pg_temp.requester_eta(), 'no estimated pickup, no route, requester',
  'after it, U-PIN gets no estimated pickup, which would be measured on the new line (waits for the student, doc item 19 (f))');
-- On T2 (version 1, no rider's stop, found with its line above): a removed pickup leaves the route stale (as
-- private.release_booking does), so search shows the straight line between T2's two ends; a version above 1 alone,
-- with no rider's stop, keeps the whole line.
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at, status)
select t.id, 1, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6176 33.9708)', b.pickup_label,
  t.departure_at + interval '11 minutes', t.departure_at + interval '11 minutes', 'removed'
from public.trips as t join public.bookings as b on b.id = 'a3300000-0000-4000-8000-000000000003'
where t.id = 'a2800000-0000-4000-8000-000000000002';
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.searched('a2800000-0000-4000-8000-000000000002', st_y(m.p), st_x(m.p), '08:00'),
  'found, ' || st_asencodedpolyline(st_makeline(t.home_pin::geometry, c.location::geometry), 5),
  'version 1 with a removed pickup: the trip stays in search, with the straight line between its ends')
from public.trips as t join public.campuses as c on c.id = t.campus_id
cross join lateral (select st_lineinterpolatepoint(st_makeline(t.home_pin::geometry, c.location::geometry), 0.5) as p) as m
where t.id = 'a2800000-0000-4000-8000-000000000002';
update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000002';
delete from public.trip_stops where booking_id = 'a3300000-0000-4000-8000-000000000003';
update public.trips set route_version = 2 where id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.searched('a2800000-0000-4000-8000-000000000002', st_y(m.p), st_x(m.p), '08:00'),
  'found, ' || st_asencodedpolyline(t.route_line::geometry, 5),
  'version 2 with no pickup or drop-off: the whole line, nothing to cut')
from public.trips as t cross join lateral (select st_lineinterpolatepoint(t.route_line::geometry, 0.5) as p) as m
where t.id = 'a2800000-0000-4000-8000-000000000002';
update public.trips set route_version = 1 where id = 'a2800000-0000-4000-8000-000000000002';

-- 5. From the campus (03 §3.5, §3.7; 02 §6.3.3, §6.3.4; plan test 9): U-DRV's trip from CST in three days at 17:00
-- to the Kaslik corner, U-INV's request to be dropped at the Jounieh highway exit, and U-DRV's next trip at 18:00.
-- The new stop is a drop-off with no promise, breaks_promise is ignored, the trip's window follows its new planned
-- arrival (02 §6.3.3), and a window that would meet the next trip is booking_conflict, from the driver's check on
-- the longer window (review round 1); the trips exclusion (23P01) behind it is reached only in a race, which part 4's
-- T-RACE tests cover.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_version)
select v.id, d.day, pg_temp.uid('U-DRV'), c.id, v.direction::public.trip_direction, 'SRID=4326;POINT(35.6267 33.9817)',
  'Kaslik', (d.day + v.dep) at time zone 'Asia/Beirut', (d.day + v.latest) at time zone 'Asia/Beirut',
  (d.day + v.planned) at time zone 'Asia/Beirut', (d.day + v.window_end) at time zone 'Asia/Beirut', 3, 1
from (values ('a2800000-0000-4000-8000-0000000000f6'::uuid, 'from_campus', time '17:00', null::time, time '17:25', time '17:55'),
             ('a2800000-0000-4000-8000-0000000000f7'::uuid, 'to_campus', time '18:00', time '18:40', time '18:35', time '19:10'))
  as v (id, direction, dep, latest, planned, window_end),
  (select (now() at time zone 'Asia/Beirut')::date + 3 as day) as d, public.campuses as c where c.code = 'CST';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, null::uuid, c.location, c.short_name, t.departure_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = 'a2800000-0000-4000-8000-0000000000f6'
union all
select t.id, 1, 'destination', t.driver_id, t.home_pin, t.home_label, t.planned_arrival_at
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f6';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000f6', 'request', t.id, pg_temp.uid('U-INV'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f6';
-- RQ3's quote, a fallback one: the campus, U-INV's drop-off 20 minutes on, the Kaslik corner p_end after the start;
-- breaks_promise is set to prove a from-campus accept ignores it.
create function pg_temp.q3(p_end interval) returns uuid
language sql as $$
  select (svc.store_route_quote(jsonb_build_object(
    'mode', 'insert', 'trip_id', t.id, 'route_version', t.route_version, 'subject_request_id', 'a3100000-0000-4000-8000-0000000000f6',
    'requested_by', t.driver_id, 'inputs_hash', repeat('6', 64),
    'stops', jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id, 'point', jsonb_build_array(st_x(o.point::geometry),
        st_y(o.point::geometry)), 'label', o.label, 'eta_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      jsonb_build_object('seq', 1, 'kind', 'dropoff', 'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Jounieh highway exit',
        'eta_at', to_char((t.departure_at + interval '20 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'leg_distance_m', 16000, 'leg_duration_s', 1200),
      jsonb_build_object('seq', 2, 'kind', 'destination', 'stop_id', d.id, 'point', '[35.6267, 33.9817]'::jsonb,
        'label', 'Kaslik', 'eta_at', to_char((t.departure_at + p_end) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'leg_distance_m', 1500, 'leg_duration_s', extract(epoch from p_end)::int - 1200)),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates', '[[35.5635492, 33.8653638], [35.6267, 33.9817]]'::jsonb),
    'distance_m', 17500, 'duration_s', extract(epoch from p_end)::int, 'detour_m', 900, 'detour_s', 180,
    'breaks_promise', true, 'shifts', '[]'::jsonb, 'provider', 'fallback', 'estimated', true)) ->> 'quote_id')::uuid
  from public.trips as t
  join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
  join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
  where t.id = 'a2800000-0000-4000-8000-0000000000f6'
$$;
create temp table fc as select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000f6', pg_temp.q3(interval '28 minutes'),
  p_probe => $p$select jsonb_build_object(
    'stops', (select string_agg(s.seq || ':' || s.kind || ':' || (s.promised_at is null)::text || ':'
        || coalesce(s.owner_id = pg_temp.uid('U-INV'), false)::text, ' ' order by s.seq)
      from public.trip_stops as s where s.trip_id = 'a2800000-0000-4000-8000-0000000000f6'),
    'trip', (select row(extract(epoch from t.planned_arrival_at - t.departure_at)::int,
        extract(epoch from t.window_end_at - t.departure_at)::int, t.route_status, t.seats_booked, t.route_version)::text
      from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f6'),
    'booking', (select row(b.pickup_offset_s, b.leg_duration_s, b.window_start_at = t.departure_at,
        b.window_end_at = t.window_end_at)::text
      from public.bookings as b join public.trips as t on t.id = b.trip_id
      where b.ride_request_id = 'a3100000-0000-4000-8000-0000000000f6'))$p$) as v;
select is((select pg_temp.out(v) from fc), 'accepted', 'from the campus, breaks_promise needs no acknowledgement');
select is((select v #>> '{probe,stops}' from fc), '0:origin:true:false 1:dropoff:true:true 2:destination:true:false',
  'U-INV''s drop-off is inserted at seq 1, with no promised time (02 §6.3.4)');
select is((select v #>> '{probe,trip}' from fc), '(1680,3480,estimated,1,2)',
  'the trip: arrival from the quote, its window that arrival + 30 min (02 §6.3.3), estimated from a fallback quote');
select is((select v #>> '{probe,booking}' from fc), '(1200,1200,t,t)',
  'the booking: the drop-off 20 minutes after departure, on board as long, the trip''s new window');
select is((select concat_ws(' ', r ->> 'message', r #>> '{detail,field}')
    from (select pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000f6', pg_temp.q3(interval '40 minutes')) as r) as x),
  'booking_conflict route_quote_id', 'a later arrival whose window meets U-DRV''s 18:00 trip: booking_conflict from the driver''s check');
-- A window that grows to 18:00 (review round 1, DL-18). First U-INV drives a trip at 17:57: only the passenger's
-- re-check on the longer window can refuse it (no constraint joins a passenger's seat and its own drives).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select 'a2800000-0000-4000-8000-0000000000e8', (dep at time zone 'Asia/Beirut')::date, pg_temp.uid('U-INV'), c.id, 'from_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', dep, null, dep + interval '33 minutes', 3
from (select t.departure_at + interval '57 minutes' as dep from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f6') as d,
  public.campuses as c where c.code = 'CST';
select is(pg_temp.out(pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000f6', pg_temp.q3(interval '30 minutes'))),
  'booking_conflict', 'the longer window meets a trip U-INV drives at 17:57: booking_conflict (the passenger''s re-check)');
delete from public.trips where id = 'a2800000-0000-4000-8000-0000000000e8';
-- Then U-DRV itself holds a seat on U-PIN's trip at 17:57: the driver's own plans are checked on the longer window.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, window_end_at, seats_total)
select 'a2800000-0000-4000-8000-0000000000e9', (dep at time zone 'Asia/Beirut')::date, pg_temp.uid('U-PIN'), c.id, 'from_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', dep, null, dep + interval '33 minutes', 3
from (select t.departure_at + interval '57 minutes' as dep from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f6') as d,
  public.campuses as c where c.code = 'CST';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e9', t.id, pg_temp.uid('U-DRV'), t.driver_id, 'confirmed', 'Kaslik', t.departure_at,
  t.window_end_at, 1 from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000e9';
select is(pg_temp.out(pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000f6', pg_temp.q3(interval '30 minutes'))),
  'booking_conflict', 'the longer window meets U-DRV''s own seat at 17:57: booking_conflict (DL-18, the driver''s plans)');
select is(pg_temp.out(pg_temp.accept('U-DRV', 'a3100000-0000-4000-8000-0000000000f6', pg_temp.q3(interval '26 minutes'))),
  'accepted', 'a window that grows only to 17:56 meets nothing: accepted');

select * from finish();
rollback;
