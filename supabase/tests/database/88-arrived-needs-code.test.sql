-- « I've arrived » never ends a trip the driver never started (design 03 TR-6, BK-6, §4.7 confirm_arrival; the PC
-- manager's decision on the student's delegation, decisions log): while trips.driver_started_at is null, a live seat
-- is refused unless its pickup code boarded it (bookings.pickup_code_at), and then only that seat completes; the
-- trip stays in_progress until the driver's « Arrived » or the auto-close. A started trip behaves as before. The
-- helpers are 40-arrival.test.sql's. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(37);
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
    arrival_source = null, boarded_at = case when p_b1 = 'boarded' then p_dep end, at_pickup_at = null,
    absent_marked_at = null, driver_no_show_reported_at = null, pickup_code_at = null,
    cancelled_at = case when p_b1 like 'cancelled%' then now() end, cancel_reason_code = null,
    cancel_reason_text = null, cancel_lead_s = null, late_cancel = null
  where id = 'a3300000-0000-4000-8000-000000000001';
  update public.trips set status = p_trip::public.trip_status, boarding_at = null,
    started_at = case when p_trip = 'in_progress' then p_dep end, arrived_at = null, completed_at = null,
    arrival_source = null, cancelled_at = null, cancelled_by = null, cancel_reason_code = null,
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

-- T1 ten minutes past its departure, on the road by the clock; p_started is the driver's own Start trip.
create function pg_temp.road(p_b1 text, p_started boolean default false) returns void
language plpgsql as $$
begin
  perform pg_temp.fresh(now() - interval '10 minutes', 'in_progress', p_b1);
  set local session_replication_role = replica;
  update public.trips set driver_started_at = case when p_started then departure_at end
  where id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.confirm(p_key integer) returns text
language sql as $$
  select pg_temp.run_as('U-ACC', format(
    $q$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001', 'c6000000-0000-4000-8000-%s')$q$,
    lpad(p_key::text, 12, '0')))
$$;
create function pg_temp.arrive(p_key integer) returns text
language sql as $$
  select pg_temp.run_as('U-DRV', format($q$select public.report_arrival('a2800000-0000-4000-8000-000000000001', null,
      'driver_tap', 'c6000000-0000-4000-8000-%s', null, '{}', true)$q$, lpad(p_key::text, 12, '0')))
$$;

-- 1. A trip never started, a seat the code did not board: refused, and nothing changes.
select pg_temp.road('confirmed');
select is(pg_temp.confirm(1), 'PT409:invalid_state', 'no Start trip, a confirmed seat: « I''ve arrived » is refused');
select is(pg_temp.detail_as('U-ACC', $$select public.confirm_arrival('a3300000-0000-4000-8000-000000000001',
    'c6000000-0000-4000-8000-000000000002')$$) ->> 'rule', 'driver_not_started', 'its detail names the case');
select is(array[(pg_temp.b1()).status::text, (pg_temp.t1()).status::text], array['confirmed', 'in_progress'],
  'the seat and the trip stay as they were');
select is(pg_temp.events('a3300000-0000-4000-8000-000000000001', 'passenger_confirmed'), 0, 'no event is kept');
select pg_temp.road('boarded');
select is(pg_temp.confirm(3), 'PT409:invalid_state',
  'a seat boarded without its code (the passenger''s « I''m on board ») is refused too');

-- 2. A seat boarded by code completes, and only it: the trip is not ended, even as the last seat on board.
select pg_temp.road('boarded');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select is(pg_temp.confirm(4), 'ok', 'boarded by code: accepted');
select is((pg_temp.b1()).status::text, 'completed', 'the passenger''s seat is completed');
select is(array[(pg_temp.t1()).status::text, (pg_temp.t1()).arrived_at::text], array['in_progress', null],
  'the trip is not ended by the last passenger''s tap');
select is((pg_temp.t1()).seats_booked::integer, 0, 'no seat is left on board');
select isnt(pg_temp.verified('U-ACC'), null, 'the passenger earns the mark (DL-19)');
select is(pg_temp.confirm(4), 'ok', 'a replay answers');
select is(pg_temp.arrive(5), 'ok', 'the driver''s « Arrived » still ends it, with no seat left on board');
select is(array[(pg_temp.t1()).status::text, (pg_temp.t1()).arrival_source::text], array['arrived', 'driver_tap'],
  'the trip arrived by the driver''s tap');

select pg_temp.road('boarded');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select is(pg_temp.confirm(6), 'ok', 'again, and the driver never taps');
select private.job_auto_close((pg_temp.t1()).planned_arrival_at + interval '1 day');
select is(array[(pg_temp.t1()).status::text, (pg_temp.t1()).arrival_source::text], array['arrived', 'cron'],
  'the auto-close ends a trip with no seat left on board');

-- 3. Another seat on board is left alone.
select pg_temp.road('boarded');
select pg_temp.add_b2('confirmed');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select is(pg_temp.confirm(7), 'ok', 'one of two seats, boarded by code');
select is(array[(pg_temp.b1()).status::text, (pg_temp.b2()).status::text, (pg_temp.t1()).status::text],
  array['completed', 'confirmed', 'in_progress'], 'only their own booking is completed');

-- 4. A seat already completed (the driver's « Dropped off ») is still confirmed, and ends nothing.
select pg_temp.road('completed');
select is(pg_temp.confirm(8), 'ok', 'a completed seat may still be confirmed');
select is((pg_temp.t1()).status::text, 'in_progress', 'and the trip stays in_progress');

-- 5. A started trip is as before: the last passenger's tap ends it.
select pg_temp.road('confirmed', true);
select is(pg_temp.confirm(9), 'ok', 'started: a confirmed seat is accepted');
select is(array[(pg_temp.b1()).status::text, (pg_temp.t1()).status::text], array['completed', 'arrived'],
  'started: the last seat ends the trip (TR-6)');

-- The only passenger, boarded by code, confirms: nothing is left to interrupt, so the driver (never started) cannot
-- cancel the trip over the completed seat, whatever the reason, and the passenger keeps the wrap-up.
select pg_temp.road('boarded');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select is(pg_temp.confirm(91), 'ok', 'control: the only seat completes');
select is(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001', 'other',
  null, 'c6000000-0000-4000-8000-0000000000aa')$$), 'PT409:invalid_state', 'a finished ride cannot be interrupted');
select is(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001', 'breakdown',
  null, 'c6000000-0000-4000-8000-0000000000ab')$$), 'PT409:invalid_state', 'for a breakdown either');
select is((pg_temp.t1()).status::text || ':' || (pg_temp.b1()).status::text, 'in_progress:completed',
  'the trip is not cancelled under a completed seat');
select is(pg_temp.run_as('U-ACC', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$), 'ok',
  'the passenger still reads the wrap-up');

-- With a second seat still on board the driver can interrupt (TR-7): that seat ends, the completed one stands, and its
-- passenger and the driver still read the wrap-up of the cancelled trip.
select pg_temp.road('boarded');
select pg_temp.add_b2('boarded');
select pg_temp.by_code('a3300000-0000-4000-8000-000000000001');
select is(pg_temp.confirm(92), 'ok', 'control: one of two seats completes');
select is(pg_temp.run_as('U-DRV', $$select public.interrupt_trip('a2800000-0000-4000-8000-000000000001', 'other',
  null, 'c6000000-0000-4000-8000-0000000000ac')$$), 'ok', 'the other seat is still on board: interrupted');
select is(array[(pg_temp.t1()).status::text, (pg_temp.b1()).status::text, (pg_temp.b2()).status::text],
  array['cancelled', 'completed', 'cancelled_by_driver'], 'only the seat on board is cancelled');
select is(pg_temp.run_as('U-ACC', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$), 'ok',
  'the completed passenger still reads the wrap-up');
select is(pg_temp.result_as('U-ACC', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$)
    #>> '{bookings,0,status}', 'completed', 'it shows their completed seat');
select is(pg_temp.run_as('U-DRV', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$), 'ok',
  'so does the driver');
select is(pg_temp.run_as('U-INV', $$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$$),
  'PT404:not_found', 'the cancelled seat''s passenger reads nothing, as on any cancelled trip');

-- A third seat of that trip carries a no-show mark (20261224213000): the completed seat and the marked one both read,
-- each passenger their own, and the cancelled seat stays out.
set local session_replication_role = replica;
update public.bookings set status = 'no_show', cancelled_at = null, completed_at = null
where id = 'a3300000-0000-4000-8000-0000000000b2';
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until, created_at)
values (pg_temp.uid('U-INV'), 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-0000000000b2', 'pending', now() + interval '23 hours', now());
set local session_replication_role = origin;
create function pg_temp.seats_of(p_code text) returns text
language sql as $$
  select string_agg(s ->> 'status', ',' order by s ->> 'status') from jsonb_array_elements(pg_temp.result_as(p_code,
    $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$) -> 'bookings') as s
$$;
select is(pg_temp.seats_of('U-DRV'), 'completed,no_show', 'the driver reads the completed seat and the marked one');
select is(pg_temp.seats_of('U-ACC'), 'completed', 'the completed passenger reads their own seat only');
select is(pg_temp.seats_of('U-INV'), 'no_show', 'the marked passenger reads theirs, to contest it');
set local session_replication_role = replica;
update public.bookings set status = 'disputed', status_before_dispute = 'boarded'
where id = 'a3300000-0000-4000-8000-0000000000b2';
delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-0000000000b2';
set local session_replication_role = origin;
select is(pg_temp.seats_of('U-DRV'), 'completed', 'an unmarked disputed seat beside a completed one is left out');

select * from finish();
rollback;
