-- B45: a setting changed in app_settings changes what the code does, at the same boundary as the default. Each
-- section shows the default's answer, changes the setting, asks again, and puts the default back. The settings
-- already covered elsewhere (trip.publish_min_lead, visibility.*, limits.*, chat.read_only_after_cancel,
-- late.grace_s under its 300 s floor in 57-late-marks, noshow.absent_after_pickup on « Absent »'s button in
-- 49-get-trip-day-state) are not repeated. late.half_refund_pct is read by no code yet (X6), so it has no test.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(29);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.set(p_key text, p_value jsonb) returns void
language sql as $$ update public.app_settings set value = p_value where key = p_key $$;
-- One statement as a persona: 'ok' or '<message> <rule>'. Its effects are kept only with p_keep.
create function pg_temp.try(p_code text, p_sql text, p_keep boolean default false) returns text
language plpgsql as $$
declare
  v text := 'ok';
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    if not p_keep then
      raise exception using errcode = 'P0099';
    end if;
  exception
    when sqlstate 'P0099' then null;
    when others then
      get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
      v := concat_ws(' ', v_message, case when v_detail ~ '^\s*\{' then v_detail::jsonb ->> 'rule' end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- 1. request.ttl (hours, 12): a request made after the change expires that much later than it was made.
create function pg_temp.ask() returns text
language sql as $$ select $q$select public.create_ride_request(p_trip_id => 'a2800000-0000-4000-8000-000000000002',
  p_pickup_lat => 33.9708, p_pickup_lng => 35.6176, p_pickup_label => 'Jounieh highway exit')$q$ $$;
create function pg_temp.asked() returns public.ride_requests
language sql stable as $$ select * from public.ride_requests
  where passenger_id = pg_temp.uid('U-UNR') and status = 'pending' $$;

select is(pg_temp.try('U-UNR', pg_temp.ask(), true), 'ok', 'request.ttl: a request with the default');
select is((pg_temp.asked()).expires_at, now() + interval '12 hours', 'it expires 12 h after it was made');
delete from public.ride_requests where id = (pg_temp.asked()).id;
select pg_temp.set('request.ttl', '3');
select is(pg_temp.try('U-UNR', pg_temp.ask(), true), 'ok', 'request.ttl 3: the same request');
select is((pg_temp.asked()).expires_at, now() + interval '3 hours', 'request.ttl 3: it expires after 3 h');
select private.job_expire_requests(now() + interval '4 hours');
select is((select status::text from public.ride_requests where passenger_id = pg_temp.uid('U-UNR')), 'expired',
  'request.ttl 3: the expiry job takes it 4 h on, where a 12 h request is still pending');
select pg_temp.set('request.ttl', '12');

-- 2. trip.publish_horizon (days, 7): publish_trip, from a campus, the same departure.
select pg_temp.set('trip.local_time_window', '{"start": "00:00", "end": "23:59"}');
create function pg_temp.publish(p_in interval) returns text
language plpgsql as $$
declare
  v_quote uuid;
  v_dep constant timestamptz := now() + p_in;
begin
  insert into private.route_quotes (mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
    detour_m, detour_s, provider, estimated, base_distance_m, base_duration_s, created_at, expires_at)
  select 'publish', pg_temp.uid('U-DRV'), repeat('c', 64), jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'eta_at', v_dep, 'label', c.short_name,
        'point', jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry))),
      jsonb_build_object('seq', 1, 'kind', 'destination', 'eta_at', v_dep + interval '22 minutes', 'label', 'Kaslik',
        'point', jsonb_build_array(35.6267, 33.9817))),
    st_makeline(c.location::geometry, st_setsrid(st_makepoint(35.6267, 33.9817), 4326))::geography,
    20300, 1320, 0, 0, 'osrm', false, 20300, 1320, now(), now() + interval '10 minutes'
  from public.campuses as c where c.code = 'CST'
  returning id into v_quote;
  return pg_temp.try('U-DRV', format($q$select public.publish_trip(p_direction => 'from_campus', p_campus_id => %L,
      p_pin_lat => 33.9817, p_pin_lng => 35.6267, p_pin_label => null, p_departure_at => %L,
      p_latest_arrival_at => null, p_seats => 3::smallint, p_route_quote_id => %L)$q$,
    (select id from public.campuses where code = 'CST'), v_dep, v_quote));
end;
$$;

select is(pg_temp.publish(interval '6 days'), 'ok', 'trip.publish_horizon 7: a trip 6 days ahead');
select pg_temp.set('trip.publish_horizon', '5');
select is(pg_temp.publish(interval '6 days'), 'horizon_exceeded horizon', 'trip.publish_horizon 5: refused');
select pg_temp.set('trip.publish_horizon', '7');

-- 3. trip.min_lead (minutes, 15): an edit's new departure (update_trip). The same departure, tomorrow at 12:00 in
-- Beirut (12 to 36 hours ahead at any time of day, and its promise stays on the same date).
create function pg_temp.edit_to_noon_tomorrow() returns text
language plpgsql as $$
declare
  v_dep constant timestamptz :=
    ((now() at time zone 'Asia/Beirut')::date + 1 + time '12:00') at time zone 'Asia/Beirut';
  v_shift interval;
begin
  select v_dep - departure_at into v_shift from public.trips where id = 'a2800000-0000-4000-8000-000000000001';
  delete from private.route_quotes where id = 'a3900000-0000-4000-8000-0000000000f1';
  insert into private.route_quotes (id, trip_id, route_version, mode, requested_by, inputs_hash, stops, route_line,
    distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, base_distance_m, base_duration_s, shifts,
    created_at, expires_at)
  select 'a3900000-0000-4000-8000-0000000000f1', t.id, t.route_version, 'edit', t.driver_id, repeat('e', 64),
    (select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'stop_id', s.id,
        'point', jsonb_build_array(st_x(s.point::geometry), st_y(s.point::geometry)), 'label', s.label,
        'eta_at', s.planned_eta_at + v_shift, 'leg_distance_m', s.leg_distance_m,
        'leg_duration_s', s.leg_duration_s) order by s.seq)
      from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed'),
    t.route_line, 20900, 1440, 0, 0, t.planned_arrival_at + v_shift, 'osrm', 20300, 1320, '[]', now(),
    now() + interval '10 minutes'
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  return pg_temp.try('U-DRV', format($q$select public.update_trip('a2800000-0000-4000-8000-000000000001', 1, %L,
      'occurrence', 'a3900000-0000-4000-8000-0000000000f1', true)$q$,
    jsonb_build_object('departure_at', v_dep, 'latest_arrival_at', v_dep + interval '25 minutes')));
end;
$$;

select is(pg_temp.edit_to_noon_tomorrow(), 'ok', 'trip.min_lead 15: a departure moved to noon tomorrow');
select pg_temp.set('trip.min_lead', '2220');
select is(pg_temp.edit_to_noon_tomorrow(), 'horizon_exceeded min_lead', 'trip.min_lead 2220 (37 hours): refused');
select pg_temp.set('trip.min_lead', '15');

-- 4. cancel.passenger_late_before (hours, 2). private.booking_rule reads the booking's snapshot first and today's
-- setting only for a key the snapshot lacks, so a change reaches new bookings, not the ones already confirmed.
create function pg_temp.terms(p_snapshot jsonb) returns text
language sql stable as $$
  select private.passenger_cancel_terms(
    jsonb_populate_record(null::public.bookings,
      jsonb_build_object('confirmed_at', now() - interval '3 days', 'rules_snapshot', p_snapshot)),
    jsonb_populate_record(null::public.trips, jsonb_build_object('departure_at', now() + interval '90 minutes')),
    now())
$$;
create temp table old_snapshot as select private.rules_snapshot() as s;

select is(pg_temp.terms('{"cancel.grace_after_accept_min": 0}'), 'late',
  'cancel.passenger_late_before 2: 90 min before is late');
select pg_temp.set('cancel.passenger_late_before', '1');
select is(pg_temp.terms('{"cancel.grace_after_accept_min": 0}'), 'window',
  'cancel.passenger_late_before 1: the same moment is free for a booking with no snapshot of it');
select is(private.rules_snapshot() ->> 'cancel.passenger_late_before', '1', 'a booking confirmed now keeps 1');
select is(pg_temp.terms((select s from old_snapshot) || '{"cancel.grace_after_accept_min": 0}'), 'late',
  'a booking confirmed before the change keeps its 2');
select pg_temp.set('cancel.passenger_late_before', '2');

-- 5. ratings.window (days, 7): B1 completed 2 days ago.
update public.app_settings set value = 'true' where key = 'features.ratings';
delete from public.ratings;
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now() - interval '2 days'
where id = 'a3300000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
create function pg_temp.rate() returns text
language sql as $$ select pg_temp.try('U-ACC', $q$select public.submit_rating(
  'a3300000-0000-4000-8000-000000000001', 5::smallint, '{}'::text[], gen_random_uuid())$q$) $$;
create function pg_temp.pending() returns integer
language plpgsql as $$
declare
  v integer;
begin
  perform tests.authenticate_as('U-ACC');
  select jsonb_array_length(public.list_pending_ratings()) into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;

select is(pg_temp.pending() || ' ' || pg_temp.rate(), '1 ok', 'ratings.window 7: listed and taken');
select pg_temp.set('ratings.window', '1');
select is(pg_temp.pending() || ' ' || pg_temp.rate(), '0 too_late', 'ratings.window 1: not listed, too late');
select pg_temp.set('ratings.window', '7');

-- 6. request.note_max_chars (200): lowered, a note that fitted is refused.
create function pg_temp.noted() returns text
language sql as $$ select pg_temp.try('U-UNR', $q$select public.create_ride_request(
  p_trip_id => 'a2800000-0000-4000-8000-000000000002', p_pickup_lat => 33.9708, p_pickup_lng => 35.6176,
  p_pickup_label => 'Jounieh highway exit', p_note => repeat('a', 21))$q$) $$;
delete from public.ride_requests where passenger_id = pg_temp.uid('U-UNR');

select is(pg_temp.noted(), 'ok', 'request.note_max_chars 200: a 21-character note');
select pg_temp.set('request.note_max_chars', '20');
select is(pg_temp.noted(), 'invalid_input max_length', 'request.note_max_chars 20: refused');
select pg_temp.set('request.note_max_chars', '200');

-- 7. The trip day (the harness of 57-late-marks): T1 in progress since 20 min, B1 confirmed, the arrival promise
-- p_late_s seconds ago; B1's pickup was 9 min ago.
create temp table baseline as
select (select max(id) from public.arrival_events) as last_event,
  (select max(id) from public.reliability_events) as last_mark;
create function pg_temp.fresh(p_late_s integer) returns void
language plpgsql as $$
declare
  d interval;
begin
  set local session_replication_role = replica;
  delete from public.arrival_events where id > (select last_event from baseline) or (booking_id is null
    and kind = 'arrived' and trip_id = 'a2800000-0000-4000-8000-000000000001');
  delete from public.reliability_events where id > (select last_mark from baseline);
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set status = 'pending'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'done';
  update public.bookings set status = 'confirmed', status_before_dispute = null, completed_at = null,
    arrival_source = null, late_by_s = null, boarded_at = null, at_pickup_at = null, pickup_code_at = now()
  where id = 'a3300000-0000-4000-8000-000000000001';
  select now() - interval '20 minutes' - t.departure_at into d from public.trips as t
  where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set status = 'in_progress', started_at = now() - interval '20 minutes', boarding_at = null,
    driver_started_at = now() - interval '20 minutes', arrived_at = null, completed_at = null, arrival_source = null,
    late_status = null, late_by_s = null, seats_booked = 1, departure_at = departure_at + d,
    planned_arrival_at = planned_arrival_at + d, window_end_at = window_end_at + d,
    occurrence_date = ((departure_at + d) at time zone 'Asia/Beirut')::date,
    latest_arrival_at = now() - pg_catalog.make_interval(secs => p_late_s)
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set planned_eta_at = planned_eta_at + d, promised_at = promised_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set window_start_at = window_start_at + d, window_end_at = window_end_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;
-- The driver's « Arrived » tap p_late_s after the promise: '<band>:<driver marks>'.
create function pg_temp.arrive(p_late_s integer) returns text
language plpgsql as $$
begin
  perform pg_temp.fresh(p_late_s);
  perform pg_temp.try('U-DRV', $q$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
    'driver_tap', 'c6000000-0000-4000-8000-0000000000e1', null)$q$, true);
  return (select t.late_status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001')
    || ':' || (select count(*) from public.reliability_events as r where r.kind::text = 'late_arrival'
      and r.trip_id = 'a2800000-0000-4000-8000-000000000001');
end;
$$;

-- late.grace_s (seconds, 300), above its floor.
select is(pg_temp.arrive(400), 'half:1', 'late.grace_s 300: 400 s late is marked');
select pg_temp.set('late.grace_s', '600');
select is(pg_temp.arrive(400), 'on_time:0', 'late.grace_s 600: the same arrival is on time');
select pg_temp.set('late.grace_s', '300');

-- late.full_refund_after_s (seconds, 900).
select is(pg_temp.arrive(901), 'full:1', 'late.full_refund_after_s 900: 901 s is full');
select pg_temp.set('late.full_refund_after_s', '1200');
select is(pg_temp.arrive(901), 'half:1', 'late.full_refund_after_s 1200: the same arrival is half');
select pg_temp.set('late.full_refund_after_s', '900');

-- contest.window (minutes, 1440).
create function pg_temp.until() returns interval
language sql stable as $$ select contest_until - now() from public.reliability_events
  where kind::text = 'late_arrival' and trip_id = 'a2800000-0000-4000-8000-000000000001' $$;
select pg_temp.arrive(901);
select is(pg_temp.until(), interval '24 hours', 'contest.window 1440: the mark can be contested for 24 h');
select is(private.job_close_contest_windows(now() + interval '2 hours'), 0, 'and is still open 2 h on');
select pg_temp.set('contest.window', '60');
select pg_temp.arrive(901);
select is(pg_temp.until(), interval '1 hour', 'contest.window 60: a new mark, for 1 h');
select is(private.job_close_contest_windows(now() + interval '2 hours'), 1, 'and it is confirmed 2 h on');
select pg_temp.set('contest.window', '1440');

-- noshow.absent_after_pickup (minutes, 5): the refusal of mark_absent, 9 min after the pickup.
create function pg_temp.absent() returns text
language plpgsql as $$
begin
  perform pg_temp.fresh(0);
  return pg_temp.try('U-DRV', $q$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c6000000-0000-4000-8000-0000000000e2')$q$);
end;
$$;
select is(pg_temp.absent(), 'ok', 'noshow.absent_after_pickup 5: « Absent » 9 min after the pickup');
select pg_temp.set('noshow.absent_after_pickup', '15');
select is(pg_temp.absent(), 'too_early', 'noshow.absent_after_pickup 15: refused');
select pg_temp.set('noshow.absent_after_pickup', '5');

-- 8. chat.read_only_after_trip (hours, 168): a thread opened for a seat whose window ended 3 h ago.
create function pg_temp.thread_send() returns text
language plpgsql as $$
declare
  v_conv uuid;
  v text;
begin
  insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
    window_end_at, confirmed_at, edit_seq_seen)
  select 'a3300000-0000-4000-8000-0000000000f1', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed',
    'Jounieh highway exit', now() - interval '4 hours', now() - interval '3 hours', now() - interval '1 day',
    t.edit_seq
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
  select c.id into v_conv from public.conversations as c
  where c.booking_id = 'a3300000-0000-4000-8000-0000000000f1';
  v := pg_temp.try('U-PIN', format($q$select public.send_message(%L, 'Hello', null, gen_random_uuid())$q$, v_conv))
    || ' ' || (select (extract(epoch from c.read_only_at - (now() - interval '3 hours'))::int / 3600)::text from public.conversations as c
      where c.id = v_conv);
  delete from public.conversations where id = v_conv;
  delete from public.bookings where id = 'a3300000-0000-4000-8000-0000000000f1';
  return v;
end;
$$;
select is(pg_temp.thread_send(), 'ok 168', 'chat.read_only_after_trip 168: the thread still takes a message');
select pg_temp.set('chat.read_only_after_trip', '1');
select is(pg_temp.thread_send(), 'invalid_state 1',
  'chat.read_only_after_trip 1: the thread was read-only from 1 h after the window, the message is refused');
select pg_temp.set('chat.read_only_after_trip', '168');

select * from finish();
rollback;
