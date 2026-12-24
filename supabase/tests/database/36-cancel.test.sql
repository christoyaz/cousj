-- B36 part 1, the cancellations (design 03 §1.3, §1.4, §1.8, §3.1 TR-5, §3.5 BK-9, BK-10, §3.7 "Removing a stop",
-- §3.13, §4.2 cancel_trip and remove_passenger, §4.6 cancel_booking and get_cancel_terms; 02 §6.3.3, §6.4.5): a
-- passenger cancels their seat (late under 2 h, unless the trip was edited or the grace runs), the driver removes a
-- passenger or cancels the trip (late under 12 h with a live booking: the ack and a reason code), and the terms the
-- app shows first. Each cancel frees the seat, removes the stop (route_version + 1, the route stale for the
-- recompute, DL-2), tells the other side and, when late, writes one confirmed late_cancel mark. Who may call each
-- RPC is the generated matrix (supabase/tests/rpc/<name>.test.sql); this file proves the rules. Fictitious people and
-- public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(69);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs p_setup as the owner, then p_sql as a persona, then (as the owner) the probe query, whose single jsonb value
-- is returned with the result: {"ok": result, "probe": …} or {state, message, detail}. Always rolled back unless
-- p_keep.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_keep boolean default false, p_setup text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_setup is not null then
      execute p_setup;
    end if;
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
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

-- The outcome in one word: ok, or the error's code.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok' else p ->> 'message' end
$$;

-- The test trips, all U-DRV's to CST, written as the owner as accept would leave them (02 §12.1's shape): T3 in
-- 70 min with B3 (U-ACC); T4 in 5 h with B4 (U-REQ) and B5 (U-PAST) and U-INV's pending request RQ4; T5 in 3 h with
-- no booking. Every booking has its pickup at a public corner, its rules snapshot and a confirmation a day ago. The
-- windows meet neither each other nor T1 (tomorrow 07:30) for any driver or passenger.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m, route_duration_s, route_version)
select v.id::uuid, (now() at time zone 'Asia/Beirut')::date, p.user_id, c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', now() + v.lead, now() + v.lead + interval '25 minutes',
  now() + v.lead + interval '22 minutes', now() + v.lead + interval '55 minutes', 3, 20300, 1320, 1
from (values ('a3600000-0000-4000-8000-000000000003', interval '70 minutes'),
             ('a3600000-0000-4000-8000-000000000004', interval '5 hours'),
             ('a3600000-0000-4000-8000-000000000005', interval '3 hours')) as v (id, lead)
join public.campuses as c on c.code = 'CST'
join tests.personas as p on p.code = 'U-DRV';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.id::text like 'a3600000-%'
union all
select t.id, 3, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id::text like 'a3600000-%';
insert into public.bookings (id, trip_id, passenger_id, driver_id, pickup_label, pickup_offset_s, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select v.id::uuid, t.id, p.user_id, t.driver_id, 'Zouk Mosbeh roundabout', 660, t.departure_at, t.window_end_at,
  now() - interval '1 day', t.edit_seq, 660, private.rules_snapshot()
from (values ('a3600000-0000-4000-8000-0000000000b3', 'a3600000-0000-4000-8000-000000000003', 'U-ACC', 1),
             ('a3600000-0000-4000-8000-0000000000b4', 'a3600000-0000-4000-8000-000000000004', 'U-REQ', 1),
             ('a3600000-0000-4000-8000-0000000000b5', 'a3600000-0000-4000-8000-000000000004', 'U-PAST', 2))
  as v (id, trip, code, seq)
join public.trips as t on t.id = v.trip::uuid
join tests.personas as p on p.code = v.code;
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s)
select b.trip_id, v.seq, 'pickup', b.passenger_id, b.id, 'SRID=4326;POINT(35.6106 33.9532)', b.pickup_label,
  t.departure_at + interval '11 minutes', t.departure_at + interval '11 minutes', 7200, 660
from (values ('a3600000-0000-4000-8000-0000000000b3', 1), ('a3600000-0000-4000-8000-0000000000b4', 1),
             ('a3600000-0000-4000-8000-0000000000b5', 2)) as v (id, seq)
join public.bookings as b on b.id = v.id::uuid join public.trips as t on t.id = b.trip_id;
update public.bookings as b set pickup_stop_id = s.id
from public.trip_stops as s where s.booking_id = b.id and b.id::text like 'a3600000-%';
update public.trips as t set seats_booked = (select count(*) from public.bookings as b where b.trip_id = t.id),
  route_version = 2 where t.id::text like 'a3600000-%';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label,
  status, expires_at)
select 'a3600000-0000-4000-8000-0000000000c4', 'request', t.id, p.user_id, t.driver_id, 'occurrence',
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', t.departure_at - interval '15 minutes'
from public.trips as t join tests.personas as p on p.code = 'U-INV'
where t.id = 'a3600000-0000-4000-8000-000000000004';

create function pg_temp.cb(p_booking text, p_ack boolean default false, p_scope text default 'occurrence',
  p_key uuid default null) returns text
language sql immutable as $$
  select format('select public.cancel_booking(%L, %L, %L, %L)', p_booking, p_scope, p_ack, p_key)
$$;
create function pg_temp.rp(p_booking text, p_ack boolean, p_code text, p_text text default null) returns text
language sql immutable as $$
  select format('select public.remove_passenger(%L, %L, %L, %L, %L)', p_booking, 'occurrence', p_code, p_text, p_ack)
$$;
create function pg_temp.ct(p_trip text, p_ack boolean default false, p_code text default null,
  p_text text default null, p_scope text default 'occurrence') returns text
language sql immutable as $$
  select format('select public.cancel_trip(%L, %L, %L, %L, %L)', p_trip, p_scope, p_code, p_text, p_ack)
$$;
create function pg_temp.terms(p_booking text, p_trip text default null) returns text
language sql immutable as $$
  select format('select public.get_cancel_terms(%L, %L)', p_booking, p_trip)
$$;

-- A booking after the call: its status, reason, late flag and stop, then its trip's seats, route version and route
-- status, then the late marks on it and the notices of p_type.
create function pg_temp.booking_probe(p_booking text, p_type text) returns text
language sql immutable as $$
  select format($p$select jsonb_build_object(
      'status', b.status, 'reason', b.cancel_reason_code, 'text', b.cancel_reason_text, 'late', b.late_cancel,
      'lead_ok', b.cancel_lead_s between 0 and 864000, 'cancelled', b.cancelled_at is not null,
      'stop', (select s.status from public.trip_stops as s where s.booking_id = b.id),
      'seats', t.seats_booked, 'version', t.route_version, 'route', t.route_status,
      'marks', (select jsonb_agg(jsonb_build_object('user', r.user_id, 'role', r.role, 'status', r.status,
          'text', r.reason_text, 'lead_ok', r.lead_s between 0 and 864000))
        from public.reliability_events as r where r.booking_id = b.id),
      'notices', (select jsonb_agg(n.user_id order by n.user_id) from public.notifications as n where n.type = %L
        and n.ctx ->> 'trip_id' = t.id::text))
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = %L$p$, p_type, p_booking)
$$;

-- 1. The new columns and the helper's grants (02 §6.3.3, §6.4.5; 03 §1.1).
select has_column('public', 'trips', 'cancel_reason_code', 'trips.cancel_reason_code (02 §6.3.3)');
select has_column('public', 'bookings', 'cancel_lead_s', 'bookings.cancel_lead_s (02 §6.4.5)');
select ok(not has_function_privilege('authenticated', 'private.end_booking(uuid, public.booking_status, public.cancel_reason, text, boolean, timestamptz)', 'execute'),
  'private.end_booking is owner only');
select ok(not has_function_privilege('authenticated', 'private.cancel_trip_core(uuid, uuid, public.cancel_reason, text, boolean, timestamptz, uuid)', 'execute'),
  'private.cancel_trip_core is owner only');
select ok(not has_function_privilege('authenticated', 'private.release_booking(uuid)', 'execute'),
  'private.release_booking is owner only');
select throws_ok($$update public.trips set status = 'cancelled' where id = 'a3600000-0000-4000-8000-000000000005'$$,
  '23514', null, 'a cancelled trip needs its cancelled_at (02 §6.3.3 CHECK)');

-- 2. cancel_booking, early (BK-9): B1 tomorrow, free.
create temp table c1 as select pg_temp.call('U-ACC', pg_temp.cb('a3300000-0000-4000-8000-000000000001'),
  pg_temp.booking_probe('a3300000-0000-4000-8000-000000000001', 'booking.cancelled_by_passenger')) as r;
select is((select r -> 'ok' from c1), jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001',
  'status', 'cancelled_by_passenger', 'late', false, 'fee_minor', null, 'refund_minor', null),
  'an early cancel returns late false and no money (X6 adds it)');
select is((select r -> 'probe' from c1) - 'notices', jsonb_build_object('status', 'cancelled_by_passenger',
  'reason', 'member_choice', 'text', null, 'late', false, 'lead_ok', true, 'cancelled', true, 'stop', 'removed',
  'seats', 0, 'version', 3, 'route', 'stale', 'marks', null),
  'the seat is freed, the stop removed, route_version + 1 and the route stale for the recompute; no mark');
select is((select r #> '{probe,notices}' from c1), jsonb_build_array(pg_temp.uid('U-DRV')),
  'the driver is told (booking.cancelled_by_passenger)');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.cb('a3300000-0000-4000-8000-000000000001'))), 'not_found',
  'the driver cannot cancel the passenger''s seat through cancel_booking');
select is(pg_temp.out(pg_temp.call('U-REQ', pg_temp.cb('a3300000-0000-4000-8000-000000000001'))), 'not_found',
  'a stranger gets not_found');
select is(pg_temp.out(pg_temp.call('U-CXL', pg_temp.cb('a3300000-0000-4000-8000-000000000002'))), 'invalid_state',
  'an already cancelled seat is invalid_state');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3300000-0000-4000-8000-000000000001', false, 'weekly'))),
  'invalid_input', 'scope weekly waits for B37');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3300000-0000-4000-8000-000000000001', false, 'every_day'))),
  'invalid_input', 'an unknown scope');

-- 3. cancel_booking, late (BK-9): B3 departs in 70 min.
create temp table c2 as select pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3')) as r;
select is((select pg_temp.out(r) from c2), 'late_fee_not_acknowledged',
  'under 2 h with free_cancel_until null counts as late (BK-9''s null case) and needs the ack');
select is((select r -> 'detail' from c2), '{"fee_minor": null, "counts_as_late": true}'::jsonb,
  'its detail says it counts as late, with no fee before X6');
create temp table c3 as select pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3', true),
  pg_temp.booking_probe('a3600000-0000-4000-8000-0000000000b3', 'booking.cancelled_by_passenger')) as r;
select is((select r #>> '{ok,late}' from c3), 'true', 'acknowledged, the late cancel goes through');
select is((select r #> '{probe,marks}' from c3), jsonb_build_array(jsonb_build_object('user', pg_temp.uid('U-ACC'),
  'role', 'passenger', 'status', 'confirmed', 'text', null, 'lead_ok', true)),
  'one confirmed late_cancel mark, role passenger (03 §3.13)');
select is((select concat_ws(' ', r #>> '{probe,late}', r #>> '{probe,seats}') from c3), 'true 0',
  'the booking says late_cancel and the seat is freed');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3'), 'select null::jsonb',
  false, $s$update public.bookings set free_cancel_until = now() + interval '70 minutes'
    where id = 'a3600000-0000-4000-8000-0000000000b3'$s$)), 'ok',
  'after a driver edit (free_cancel_until = the departure, DL-3) the same cancel is free, no ack');
select is(pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3'), 'select null::jsonb', false,
  $s$update public.bookings set free_cancel_until = now() - interval '1 minute'
    where id = 'a3600000-0000-4000-8000-0000000000b3'$s$) ->> 'message', 'late_fee_not_acknowledged',
  'a free_cancel_until already past frees nothing');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3'), 'select null::jsonb',
  false, $s$update public.bookings set confirmed_at = now() - interval '10 minutes',
    rules_snapshot = rules_snapshot || '{"cancel.grace_after_accept_min": 30}' where id = 'a3600000-0000-4000-8000-0000000000b3'$s$)),
  'ok', 'inside the grace after acceptance (the snapshot''s cancel.grace_after_accept_min) the cancel is free');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3'), 'select null::jsonb',
  false, $s$update public.bookings set rules_snapshot = rules_snapshot || '{"cancel.passenger_late_before": 1}'
    where id = 'a3600000-0000-4000-8000-0000000000b3'$s$)), 'ok',
  'the window is the booking''s snapshot (1 h there), not today''s setting');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3'), 'select null::jsonb',
  false, $s$update public.bookings set status = 'boarded' where id = 'a3600000-0000-4000-8000-0000000000b3'$s$)),
  'invalid_state', 'a boarded passenger cannot cancel');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3', true),
  'select null::jsonb', false, $s$update public.trips set status = 'in_progress' where id = 'a3600000-0000-4000-8000-000000000003';
    update public.trips set status = 'arrived' where id = 'a3600000-0000-4000-8000-000000000003'$s$)),
  'invalid_state', 'nor once the trip arrived');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3600000-0000-4000-8000-0000000000b3', true),
  'select null::jsonb', false, $s$update public.trips set status = 'in_progress' where id = 'a3600000-0000-4000-8000-000000000003'$s$)),
  'ok', 'a passenger not yet picked up may still cancel once the trip started (BK-9: not boarded, not arrived)');

-- get_cancel_terms on B1 before 4. cancels it for good (03 §4.6).
select is(pg_temp.call('U-ACC', pg_temp.terms('a3300000-0000-4000-8000-000000000001')) -> 'ok',
  '{"free": true, "reason": "window", "counts_as_late": false, "fee_pct": null, "fee_minor": null,
    "reason_required": false, "passengers_affected": null, "weekly": null}'::jsonb, 'B1 for its passenger: free, outside the window');

-- 4. Idempotency (03 §1.4).
create temp table c4 as select pg_temp.call('U-ACC', pg_temp.cb('a3300000-0000-4000-8000-000000000001', false,
  'occurrence', 'a3600000-0000-4000-8000-0000000000e1'), 'select null::jsonb', true) as r;
select is(pg_temp.call('U-ACC', pg_temp.cb('a3300000-0000-4000-8000-000000000001', false, 'occurrence',
  'a3600000-0000-4000-8000-0000000000e1')) -> 'ok', (select r -> 'ok' from c4),
  'a replay with the same key returns the stored response');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.cb('a3300000-0000-4000-8000-000000000001', true, 'occurrence',
  'a3600000-0000-4000-8000-0000000000e1'))), 'idempotency_key_reused', 'the same key with other arguments');

-- 5. remove_passenger (BK-10): B3, 70 min away, inside the driver's 12 h.
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', false, 'car_problem'))),
  'late_fee_not_acknowledged', 'a late removal needs the ack');
select is(pg_temp.call('U-DRV', pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', true, null)) -> 'detail',
  '{"field": "reason_code", "rule": "required"}'::jsonb, 'and a reason code (03 §4.2)');
select is(pg_temp.call('U-DRV', pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', true, 'member_choice')) -> 'detail',
  '{"field": "reason_code", "rule": "allowed"}'::jsonb, 'only the driver''s reasons (03 §4.2)');
select is(pg_temp.call('U-DRV', pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', true, 'other', repeat('x', 141)))
  -> 'detail', '{"field": "reason_text", "rule": "clean_text_140"}'::jsonb, 'a reason text over 140 characters');
create temp table r1 as select pg_temp.call('U-DRV',
  pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', true, 'car_problem', 'Flat tyre this morning'),
  pg_temp.booking_probe('a3600000-0000-4000-8000-0000000000b3', 'booking.removed_by_driver')) as r;
select is((select r -> 'ok' from r1), jsonb_build_object('booking_id', 'a3600000-0000-4000-8000-0000000000b3',
  'status', 'cancelled_by_driver', 'late', true), 'acknowledged with a reason, the passenger is removed');
select is((select r -> 'probe' from r1), jsonb_build_object('status', 'cancelled_by_driver', 'reason', 'car_problem',
  'text', 'Flat tyre this morning', 'late', true, 'lead_ok', true, 'cancelled', true, 'stop', 'removed', 'seats', 0,
  'version', 3, 'route', 'stale', 'marks', jsonb_build_array(jsonb_build_object('user', pg_temp.uid('U-DRV'),
    'role', 'driver', 'status', 'confirmed', 'text', 'Flat tyre this morning', 'lead_ok', true)),
  'notices', jsonb_build_array(pg_temp.uid('U-ACC'))),
  'the reason is kept and shown, one driver mark for the call, the passenger told (booking.removed_by_driver)');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', true, 'other'))),
  'not_found', 'the passenger cannot use remove_passenger');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', true, 'other'),
  'select null::jsonb', false, format($s$insert into public.blocks (blocker_id, blocked_id) values (%L, %L)$s$,
    pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')))), 'not_found', 'across a block the booking is not_found (RQ-6 is the block''s)');
select is((select concat_ws(' ', r #>> '{ok,late}', r #>> '{probe,late}', coalesce(r #>> '{probe,marks}', 'no marks'))
  from (select pg_temp.call('U-DRV', pg_temp.rp('a3600000-0000-4000-8000-0000000000b3', false, null),
    pg_temp.booking_probe('a3600000-0000-4000-8000-0000000000b3', 'booking.removed_by_driver'), false,
    $s$update public.bookings set rules_snapshot = rules_snapshot || '{"cancel.driver_late_before": 1}'
      where id = 'a3600000-0000-4000-8000-0000000000b3'$s$) as r) as x), 'false false no marks',
  'outside the snapshot''s driver window the removal is free, with no code and no mark (round 2)');

-- 6. cancel_trip (TR-5): T4 in 5 h with two passengers and a pending request.
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.ct('a3600000-0000-4000-8000-000000000004'))),
  'late_fee_not_acknowledged', 'under 12 h with live bookings it is late and needs the ack');
select is(pg_temp.call('U-DRV', pg_temp.ct('a3600000-0000-4000-8000-000000000004', true)) -> 'detail',
  '{"field": "reason_code", "rule": "required"}'::jsonb, 'and a reason code');
create temp table t1 as select pg_temp.call('U-DRV', pg_temp.ct('a3600000-0000-4000-8000-000000000004', true, 'illness',
  'Sorry, fever'), $p$select jsonb_build_object(
    'trip', (select jsonb_build_object('status', t.status, 'cancelled', t.cancelled_at is not null, 'by', t.cancelled_by,
      'code', t.cancel_reason_code, 'text', t.cancel_reason_text, 'late', t.late_cancel, 'seats', t.seats_booked)
      from public.trips as t where t.id = 'a3600000-0000-4000-8000-000000000004'),
    'bookings', (select jsonb_agg(jsonb_build_object('status', b.status, 'reason', b.cancel_reason_code, 'late',
      b.late_cancel) order by b.id) from public.bookings as b where b.trip_id = 'a3600000-0000-4000-8000-000000000004'),
    'stops', (select jsonb_agg(s.status order by s.seq) from public.trip_stops as s
      where s.trip_id = 'a3600000-0000-4000-8000-000000000004' and s.kind = 'pickup'),
    'request', (select jsonb_build_object('status', r.status, 'reason', r.closed_reason) from public.ride_requests as r
      where r.id = 'a3600000-0000-4000-8000-0000000000c4'),
    'notices', (select jsonb_agg(n.user_id order by n.user_id) from public.notifications as n
      where n.type = 'trip.cancelled' and n.ctx ->> 'trip_id' = 'a3600000-0000-4000-8000-000000000004'),
    'notice_text', (select n.ctx ->> 'reason_text' from public.notifications as n where n.type = 'trip.cancelled'
      and n.ctx ->> 'trip_id' = 'a3600000-0000-4000-8000-000000000004' limit 1),
    'marks', (select jsonb_agg(jsonb_build_object('user', r.user_id, 'role', r.role, 'booking', r.booking_id,
      'status', r.status)) from public.reliability_events as r where r.trip_id = 'a3600000-0000-4000-8000-000000000004'))$p$) as r;
select is((select r -> 'ok' from t1), jsonb_build_object('cancelled_trip_ids',
  jsonb_build_array('a3600000-0000-4000-8000-000000000004'), 'late', true, 'refunded_bookings', 2),
  'acknowledged with a reason, the trip is cancelled');
select is((select r #> '{probe,trip}' from t1), '{"status": "cancelled", "cancelled": true, "by": "member",
  "code": "illness", "text": "Sorry, fever", "late": true, "seats": 0}'::jsonb, 'the trip keeps who, why and late');
select is((select r #> '{probe,bookings}' from t1), '[{"status": "cancelled_by_driver", "reason": "trip_cancelled",
  "late": true}, {"status": "cancelled_by_driver", "reason": "trip_cancelled", "late": true}]'::jsonb,
  'both live bookings are cancelled by the driver (BK-10)');
select is((select r #> '{probe,stops}' from t1), '["removed", "removed"]'::jsonb, 'their stops are removed');
select is((select r #> '{probe,request}' from t1), '{"status": "cancelled", "reason": "trip_cancelled"}'::jsonb,
  'the pending request is cancelled (TR-5)');
select is((select r #> '{probe,notices}' from t1), (select jsonb_agg(u order by u) from unnest(array[
  pg_temp.uid('U-REQ'), pg_temp.uid('U-PAST'), pg_temp.uid('U-INV')]) as u),
  'the passengers and the requester are told (trip.cancelled)');
select is((select r #>> '{probe,notice_text}' from t1), 'Sorry, fever', 'with the driver''s short reason, when late');
select is((select r #> '{probe,marks}' from t1), jsonb_build_array(jsonb_build_object('user', pg_temp.uid('U-DRV'),
  'role', 'driver', 'booking', null, 'status', 'confirmed')), 'one driver mark for the call (03 §3.13)');
select is((select r -> 'probe' from (select pg_temp.call('U-DRV', pg_temp.ct('a3600000-0000-4000-8000-000000000004', false,
  'schedule_change', 'New timetable'), $p$select jsonb_build_object(
    'late', (select t.late_cancel from public.trips as t where t.id = 'a3600000-0000-4000-8000-000000000004'),
    'marks', (select count(*) from public.reliability_events as r where r.trip_id = 'a3600000-0000-4000-8000-000000000004'),
    'reasons', (select count(*) from public.notifications as n where n.type = 'trip.cancelled'
      and n.ctx ->> 'trip_id' = 'a3600000-0000-4000-8000-000000000004' and (n.ctx ? 'reason_text' or n.ctx ? 'reason_code')),
    'notices', (select count(*) from public.notifications as n where n.type = 'trip.cancelled'
      and n.ctx ->> 'trip_id' = 'a3600000-0000-4000-8000-000000000004'))$p$, false,
  $s$update public.app_settings set value = '1' where key = 'cancel.driver_late_before'$s$) as r) as x),
  '{"late": false, "marks": 0, "reasons": 0, "notices": 3}'::jsonb,
  'outside today''s driver window (1 h here) a cancel with live bookings is free: no mark, no reason in the notices (round 2)');
select is(pg_temp.call('U-DRV', pg_temp.ct('a3600000-0000-4000-8000-000000000005')) -> 'ok',
  '{"cancelled_trip_ids": ["a3600000-0000-4000-8000-000000000005"], "late": false, "refunded_bookings": 0}'::jsonb,
  'with no live booking it is never late (TR-5), even inside 12 h');
select is(pg_temp.call('U-DRV', pg_temp.ct('a2800000-0000-4000-8000-000000000002')) #>> '{ok,late}', 'false',
  'T2, two days away, is free');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.ct('a3600000-0000-4000-8000-000000000004', true, 'other'),
  'select null::jsonb', false, $s$update public.trips set status = 'in_progress' where id = 'a3600000-0000-4000-8000-000000000004'$s$)),
  'invalid_state', 'a started trip is interrupted, not cancelled');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.ct('a2800000-0000-4000-8000-000000000001'))), 'not_found',
  'a passenger cannot cancel the trip');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.ct('a2800000-0000-4000-8000-000000000002', false, null, null,
  'series_future'))), 'invalid_input', 'series_future waits for B29');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.ct('a2800000-0000-4000-8000-000000000002', false, 'holiday'),
  'select null::jsonb', false, $s$update public.profile_private set account_status = 'suspended',
    suspended_until = now() + interval '1 day' where user_id = (select user_id from tests.personas where code = 'U-DRV')$s$)),
  'ok', 'a suspended driver may still cancel (assert_not_deleted, 03 §4.2)');

-- 7. get_cancel_terms (03 §4.6; 05 M31).
select is(pg_temp.call('U-ACC', pg_temp.terms('a3600000-0000-4000-8000-0000000000b3')) -> 'ok',
  '{"free": false, "reason": "late", "counts_as_late": true, "fee_pct": null, "fee_minor": null,
    "reason_required": false, "passengers_affected": null, "weekly": null}'::jsonb, 'B3 for its passenger: late');
select is(pg_temp.call('U-ACC', pg_temp.terms('a3600000-0000-4000-8000-0000000000b3'), 'select null::jsonb', false,
  $s$update public.bookings set free_cancel_until = now() + interval '70 minutes'
    where id = 'a3600000-0000-4000-8000-0000000000b3'$s$) #>> '{ok,reason}', 'trip_edited',
  'after an edit: free, because the trip was edited');
select is(pg_temp.call('U-DRV', pg_temp.terms('a3600000-0000-4000-8000-0000000000b3')) -> 'ok',
  '{"free": false, "reason": "late", "counts_as_late": true, "fee_pct": null, "fee_minor": null,
    "reason_required": true, "passengers_affected": 1, "weekly": null}'::jsonb, 'B3 for its driver: the removal''s terms');
select is(pg_temp.call('U-DRV', pg_temp.terms(null, 'a3600000-0000-4000-8000-000000000004')) -> 'ok',
  '{"free": false, "reason": "late", "counts_as_late": true, "fee_pct": null, "fee_minor": null,
    "reason_required": true, "passengers_affected": 2, "weekly": null}'::jsonb, 'T4 for its driver: the trip cancel''s terms');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.terms(null, 'a3600000-0000-4000-8000-000000000004'))), 'not_found',
  'the trip form is the driver''s only');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.terms(null, null))), 'invalid_input', 'neither a booking nor a trip');
select is(pg_temp.out(pg_temp.call('U-ACC', pg_temp.terms('a3300000-0000-4000-8000-000000000001',
  'a2800000-0000-4000-8000-000000000001'))), 'invalid_input', 'both a booking and a trip');

select is(pg_temp.out(pg_temp.call('U-CXL', pg_temp.terms('a3300000-0000-4000-8000-000000000002'))), 'invalid_state',
  'no terms for a seat already cancelled (review round 1)');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.terms(null, 'a3600000-0000-4000-8000-000000000005'),
  'select null::jsonb', false, $s$update public.trips set status = 'in_progress' where id = 'a3600000-0000-4000-8000-000000000005'$s$)),
  'invalid_state', 'no trip-cancel terms once the trip started');
-- private.release_booking for B38's no-shows: a live seat gives back its seat and stop; a second call changes nothing.
select is((select r -> 'probe' from (select pg_temp.call('U-DRV', 'select null::jsonb',
  $p$select jsonb_build_object('stop', (select s.status from public.trip_stops as s
      where s.booking_id = 'a3600000-0000-4000-8000-0000000000b3'), 'seats', t.seats_booked, 'version', t.route_version)
    from public.trips as t where t.id = 'a3600000-0000-4000-8000-000000000003'$p$, false,
  $s$select private.release_booking('a3600000-0000-4000-8000-0000000000b3');
    update public.bookings set status = 'no_show' where id = 'a3600000-0000-4000-8000-0000000000b3';
    select private.release_booking('a3600000-0000-4000-8000-0000000000b3')$s$) as r) as x),
  '{"stop": "removed", "seats": 0, "version": 3}'::jsonb, 'release_booking frees a live seat once, never twice');

-- RU-PCX and RU-DCX (09 §4.7): the two late-cancel boundaries, to the second, on the rules' own functions.
create function pg_temp.pcx(p_before interval) returns text language sql stable as $$
  select private.passenger_cancel_terms(
    jsonb_populate_record(null::public.bookings, jsonb_build_object('confirmed_at', now() - interval '3 days',
      'rules_snapshot', '{"cancel.passenger_late_before": 2, "cancel.grace_after_accept_min": 0}'::jsonb)),
    jsonb_populate_record(null::public.trips, jsonb_build_object('departure_at', now() + p_before)),
    now())
$$;
select is(pg_temp.pcx(interval '2 hours'), 'window', 'RU-PCX: 2 h 00 min 00 s before the departure is free');
select is(pg_temp.pcx(interval '1 hour 59 minutes 59 seconds'), 'late', 'RU-PCX: 1 h 59 min 59 s before is late');
select ok(not private.driver_cancel_is_late(now() + interval '12 hours', 12, now()),
  'RU-DCX: 12 h 00 min 00 s before the departure is not late');
select ok(private.driver_cancel_is_late(now() + interval '11 hours 59 minutes 59 seconds', 12, now()),
  'RU-DCX: 11 h 59 min 59 s before is late');

select * from finish();
rollback;
