-- B37 part 3b (design 03 §3.6 renewal step, DL-8, SB-1, SB-3, §1.8): the standing weekly seats renew in the transaction that
-- materialises the occurrence. The job runs at fixed instants of June 2027 (Asia/Beirut, UTC+3) on the fixture series S1
-- (U-DRV to CST, Monday to Friday at 07:30) with SB1, U-ACC's standing Monday seat picked up 5 minutes after the departure.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(57);
set local search_path = "$user", public, extensions;

create function pg_temp.at(p_local text) returns timestamptz
language sql immutable as $$ select p_local::timestamp at time zone 'Asia/Beirut' $$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.s1() returns uuid
language sql immutable as $$ select 'a2900000-0000-4000-8000-000000000001'::uuid $$;
-- Monday 28 Jun 2027's occurrence of S1.
create function pg_temp.mon() returns uuid
language sql stable as $$ select t.id from public.trips as t where t.series_id = pg_temp.s1() and t.occurrence_date = date '2027-06-28' $$;
-- The bookings on S1's trips as "date passenger-code status", in date order.
create function pg_temp.bk() returns text[]
language sql stable as $$
  select coalesce(array_agg(t.occurrence_date || ' ' || p.code || ' ' || b.status order by t.occurrence_date, p.code), '{}')
  from public.bookings as b join public.trips as t on t.id = b.trip_id join tests.personas as p on p.user_id = b.passenger_id
  where t.series_id = pg_temp.s1()
$$;
create function pg_temp.inbox(p_code text, p_type text) returns bigint
language sql stable as $$
  select count(*) from public.notifications as n where n.user_id = pg_temp.uid(p_code) and n.type = p_type
$$;
create function pg_temp.run(p_local text default '2027-06-28 05:00') returns integer
language sql as $$ select private.job_materialise_series(pg_temp.at(p_local)) $$;
-- Clears what a run made on S1: its bookings, their conversations, its trips (the fixture trips stay).
create function pg_temp.reset() returns void
language plpgsql as $$
begin
  delete from public.conversations where booking_id in (select b.id from public.bookings as b join public.trips as t on t.id = b.trip_id
    where t.series_id = pg_temp.s1());
  delete from public.bookings where trip_id in (select t.id from public.trips as t where t.series_id = pg_temp.s1());
  delete from public.trips where series_id = pg_temp.s1();
  delete from public.notifications where type in ('booking.renewed', 'series_booking.ended');
end;
$$;
-- Copies a fixture trip with some columns changed (the generated ones are left to the table).
create function pg_temp.copy_trip(p_from uuid, p_patch jsonb) returns void
language plpgsql as $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(c.column_name), ', ') into v_cols from information_schema.columns as c
  where c.table_schema = 'public' and c.table_name = 'trips' and c.is_generated = 'NEVER';
  execute format('insert into public.trips (%1$s) select %1$s from jsonb_populate_record(null::public.trips, %2$L::jsonb)', v_cols,
    (select to_jsonb(t) || p_patch from public.trips as t where t.id = p_from));
end;
$$;
-- A second standing Monday seat (U-CXL, picked up 100 s after the departure).
create function pg_temp.second_seat(p_offset integer default 100) returns void
language sql as $$
  insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  values ('a3700000-0000-4000-8000-0000000000f2', pg_temp.s1(), pg_temp.uid('U-CXL'), pg_temp.uid('U-DRV'), 1, 'Jounieh', p_offset)
$$;

-- 1. The first run: Monday's occurrence is made with U-ACC's seat on it; the other days have none.
select is(pg_temp.run(), 4, 'the first run makes four occurrences');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'and renews the standing Monday seat on Monday''s only');
select is((select concat_ws(' ', b.series_booking_id = 'a3700000-0000-4000-8000-000000000001', b.driver_id = pg_temp.uid('U-DRV'),
    b.pickup_label, b.pickup_offset_s, b.window_start_at = t.departure_at, b.window_end_at = t.window_end_at,
    b.edit_seq_seen = t.edit_seq, b.payment_mode, b.ride_request_id is null)
  from public.bookings as b join public.trips as t on t.id = b.trip_id where t.id = pg_temp.mon()),
  't t Zouk Mosbeh 300 t t t none t', 'the booking carries the seat, the driver, the pickup and the trip''s window; no wallet yet');
select is((select concat_ws(' ', st.seq, st.kind, st.owner_id = pg_temp.uid('U-ACC'), st.label,
    to_char(st.planned_eta_at at time zone 'Asia/Beirut', 'HH24:MI'), st.promised_at = st.planned_eta_at,
    st.id = b.pickup_stop_id, st.booking_id = b.id, st.status)
  from public.trip_stops as st join public.bookings as b on b.id = st.booking_id where st.trip_id = pg_temp.mon()),
  '1 pickup t Zouk Mosbeh 07:35 t t t pending', 'its pickup stop sits at seq 1, 5 minutes after the departure, promised at that time');
select is((select st.seq from public.trip_stops as st where st.trip_id = pg_temp.mon() and st.kind = 'destination'), 2::smallint,
  'and the campus stop moved up to seq 2');
select is((select concat_ws(' ', t.seats_booked, t.route_version, t.route_status) from public.trips as t where t.id = pg_temp.mon()),
  '1 2 stale', 'the trip counts the seat, bumps its route version and leaves the route stale for the recompute');
select is((select count(*) from public.conversations as c where c.booking_id = (select b.id from public.bookings as b
  where b.trip_id = pg_temp.mon())), 1::bigint, 'a conversation opens with the booking');
select is(pg_temp.inbox('U-ACC', 'booking.renewed'), 1::bigint, 'the passenger is told in-app, once');
select is((select (n.ctx - 'booking_id' - 'trip_id' - 'campus_id' - 'direction') = '{}'::jsonb and n.ctx ->> 'trip_id' = pg_temp.mon()::text
  from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'booking.renewed'), true,
  'the notice names only the trip, the booking, the campus and the direction');
select is(pg_temp.inbox('U-DRV', 'booking.renewed'), 0::bigint, 'the driver gets trip.materialised, not booking.renewed');
select is((select t.seats_booked from public.trips as t where t.series_id = pg_temp.s1() and t.occurrence_date = date '2027-06-29'),
  0::smallint, 'Tuesday''s occurrence stays empty');

-- 2. Idempotent: the same run again, and a later one, make nothing new.
select is(pg_temp.run(), 0, 'the same run again makes nothing');
select is(pg_temp.run('2027-06-28 05:30'), 0, 'a later run makes nothing either');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'and the seat has one booking');
select is(pg_temp.inbox('U-ACC', 'booking.renewed'), 1::bigint, 'with one notice');

-- 3. A day the passenger cancelled stays cancelled (the catch-up must not make the booking again).
savepoint cancelled_day;
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = pg_temp.at('2027-06-28 05:10') where trip_id = pg_temp.mon();
select pg_temp.run('2027-06-28 05:30');
select is(pg_temp.bk(), array['2027-06-28 U-ACC cancelled_by_passenger'], 'a cancelled day gets no new booking');
rollback to savepoint cancelled_day;
savepoint removed_by_driver;
update public.bookings set status = 'cancelled_by_driver', cancelled_at = pg_temp.at('2027-06-28 05:10') where trip_id = pg_temp.mon();
select pg_temp.run('2027-06-28 05:30');
select is(pg_temp.bk(), array['2027-06-28 U-ACC cancelled_by_driver'], 'a seat the driver removed from that day is not made again');
rollback to savepoint removed_by_driver;

-- 4. Seats that do not renew: paused, ended, another weekday, a suspended passenger, a block either way.
savepoint paused_seat;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'a paused seat is not renewed');
rollback to savepoint paused_seat;

savepoint other_weekday;
select pg_temp.reset();
update public.series_bookings set weekday = 2 where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
select is(pg_temp.bk(), array['2027-06-29 U-ACC confirmed'], 'a Tuesday seat is renewed on Tuesday''s occurrence only');
rollback to savepoint other_weekday;

savepoint ended_seat;
select pg_temp.reset();
update public.series_bookings set status = 'ended', ended_at = now(), ended_reason = 'passenger_ended'
  where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'an ended seat is not renewed');
rollback to savepoint ended_seat;

savepoint suspended;
select pg_temp.reset();
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-07-30 00:00')
  where user_id = pg_temp.uid('U-ACC');
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'a suspended passenger''s seat is not renewed');
select is(pg_temp.inbox('U-ACC', 'booking.renewed'), 0::bigint, 'and nobody is told');
rollback to savepoint suspended;

savepoint blocked_by_driver;
select pg_temp.reset();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'a block by the driver: no renewal');
select is((select count(*) from public.notifications as n where n.type in ('booking.renewed', 'series_booking.ended')), 0::bigint,
  'and no notice that would show the block');
select is((select sb.status::text from public.series_bookings as sb where sb.id = 'a3700000-0000-4000-8000-000000000001'), 'active',
  'the seat stays as it is (the policy hides it while the block stands)');
rollback to savepoint blocked_by_driver;
savepoint blocked_by_passenger;
select pg_temp.reset();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'a block by the passenger: no renewal either');
rollback to savepoint blocked_by_passenger;

-- 5. The passenger's own overlapping trip: U-ACC drives a trip at 07:40 that Monday.
savepoint overlap;
select pg_temp.reset();
select pg_temp.copy_trip('a2800000-0000-4000-8000-000000000001', jsonb_build_object(
  'id', 'a2800000-0000-4000-8000-0000000000e1', 'driver_id', pg_temp.uid('U-ACC'),
  'departure_at', pg_temp.at('2027-06-28 07:40'), 'latest_arrival_at', pg_temp.at('2027-06-28 08:10'),
  'planned_arrival_at', pg_temp.at('2027-06-28 08:00'), 'window_end_at', pg_temp.at('2027-06-28 08:40'),
  'series_id', null, 'occurrence_date', date '2027-06-28', 'seats_booked', 0));
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'a passenger who drives an overlapping trip that day is skipped');
rollback to savepoint overlap;

-- 6. No free seat, and the order of the seats: one seat left, two standing passengers; the earlier pickup renews.
savepoint no_seat;
select pg_temp.reset();
update public.trip_series set seats_total = 1 where id = pg_temp.s1();
select pg_temp.second_seat(100);
select pg_temp.run();
select is(pg_temp.bk(), array['2027-06-28 U-CXL confirmed'], 'with one seat left, the standing passenger picked up first gets it');
select is((select t.seats_booked from public.trips as t where t.id = pg_temp.mon()), 1::smallint, 'and the trip is full');
rollback to savepoint no_seat;
savepoint two_seats;
select pg_temp.reset();
select pg_temp.second_seat(100);
select pg_temp.run();
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed', '2027-06-28 U-CXL confirmed'], 'two standing passengers are both renewed');
select is((select array_agg(st.label || ' ' || st.seq order by st.seq) from public.trip_stops as st where st.trip_id = pg_temp.mon()),
  array['Kaslik 0', 'Jounieh 1', 'Zouk Mosbeh 2', 'CST Mar Roukoz 3'], 'their pickups follow the offsets, the campus stop last');
select is((select t.route_version from public.trips as t where t.id = pg_temp.mon()), 3, 'each seat bumps the route version');
rollback to savepoint two_seats;

-- 7. A drop-off after the campus: the stop kind and no promise.
savepoint from_campus;
select pg_temp.reset();
update public.trip_series set direction = 'from_campus', local_latest_arrival_time = null where id = pg_temp.s1();
select pg_temp.run();
select is((select concat_ws(' ', st.seq, st.kind, st.promised_at is null) from public.trip_stops as st
  where st.trip_id = pg_temp.mon() and st.owner_id = pg_temp.uid('U-ACC')), '1 dropoff t', 'from the campus the stop is a drop-off with no promise');
rollback to savepoint from_campus;

-- 8. The catch-up: an occurrence made while the seat was paused gets its booking when the seat is active again, and not inside the lead.
savepoint catch_up;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'set-up: Monday''s occurrence exists with no booking');
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run('2027-06-28 07:01');
select is(pg_temp.bk(), '{}'::text[], 'a run inside the lead (Monday''s 07:30 is within 30 minutes) makes no booking');
select pg_temp.run('2027-06-28 05:30');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'a later run outside the lead fills the occurrence made earlier');
select is(pg_temp.inbox('U-ACC', 'booking.renewed'), 1::bigint, 'and tells the passenger once');
select is((select b.free_cancel_until = t.departure_at from public.bookings as b join public.trips as t on t.id = b.trip_id
  where t.id = pg_temp.mon()), true, 'a seat added to an open occurrence is free to cancel until the departure');
rollback to savepoint catch_up;
-- ... and the renewal made with the occurrence has no such promise.
select is((select b.free_cancel_until from public.bookings as b where b.trip_id = pg_temp.mon()), null::timestamptz,
  'a seat renewed with its new occurrence follows the normal cancel terms');

-- 8b. The same need: a confirmed seat that day to the same campus (another driver, 14:00) is enough; the standing seat is skipped.
-- With a pending request of the passenger for that need and an open pin, a renewal withdraws the request and matches the pin.
create function pg_temp.afternoon_trip() returns void
language plpgsql as $$
begin
  perform pg_temp.copy_trip('a2800000-0000-4000-8000-000000000001', jsonb_build_object(
    'id', 'a2800000-0000-4000-8000-0000000000e2', 'driver_id', pg_temp.uid('U-CXL'),
    'departure_at', pg_temp.at('2027-06-28 14:00'), 'latest_arrival_at', pg_temp.at('2027-06-28 14:30'),
    'planned_arrival_at', pg_temp.at('2027-06-28 14:22'), 'window_end_at', pg_temp.at('2027-06-28 15:00'),
    'series_id', null, 'occurrence_date', date '2027-06-28', 'seats_booked', 0));
end;
$$;
savepoint same_need;
select pg_temp.reset();
select pg_temp.afternoon_trip();
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s, window_start_at, window_end_at,
  edit_seq_seen)
values ('a2800000-0000-4000-8000-0000000000e2', pg_temp.uid('U-ACC'), pg_temp.uid('U-CXL'), 'confirmed', 'Somewhere', 60,
  pg_temp.at('2027-06-28 14:00'), pg_temp.at('2027-06-28 15:00'), 1);
select pg_temp.run();
select is(pg_temp.bk(), '{}'::text[], 'a passenger with a confirmed seat that day to the campus is not renewed (same need)');
rollback to savepoint same_need;

savepoint siblings;
select pg_temp.reset();
select pg_temp.afternoon_trip();
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status, expires_at)
values ('a3100000-0000-4000-8000-0000000000e1', 'request', 'a2800000-0000-4000-8000-0000000000e2', pg_temp.uid('U-ACC'),
  pg_temp.uid('U-CXL'), 'occurrence', 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending',
  pg_temp.at('2027-06-28 13:00'));
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date, local_time,
  needed_at, expires_at)
select 'a3200000-0000-4000-8000-0000000000e1', pg_temp.uid('U-ACC'), c.id, 'to_campus', 'SRID=4326;POINT(35.6078 33.9468)',
  'Zouk Mikael highway bridge', 'arrive_by', date '2027-06-28', time '08:00', pg_temp.at('2027-06-28 08:00'), pg_temp.at('2027-06-28 07:45')
from public.campuses as c where c.code = 'CST';
select pg_temp.run();
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'set-up: the standing seat is renewed');
select is((select r.status || ' ' || r.closed_reason from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-0000000000e1'),
  'withdrawn sibling_accepted', 'the passenger''s other pending request for that need is withdrawn');
select is(pg_temp.inbox('U-CXL', 'request.auto_withdrawn'), 1::bigint, 'and its driver told');
select is((select p.status || ' ' || (p.matched_booking_id = (select b.id from public.bookings as b where b.trip_id = pg_temp.mon()))
  from public.passenger_requests as p where p.id = 'a3200000-0000-4000-8000-0000000000e1'), 'matched true',
  'the passenger''s open pin for that need is matched to the renewed booking');
rollback to savepoint siblings;

-- 8c. The stop goes where its time puts it: a pickup at 07:45 already on the trip comes after the 07:35 standing pickup.
savepoint stop_order;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
update public.trip_stops set seq = 2 where trip_id = pg_temp.mon() and kind = 'destination';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s, window_start_at, window_end_at,
  edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e3', t.id, pg_temp.uid('U-CXL'), t.driver_id, 'confirmed', 'Jounieh', 900, t.departure_at,
  t.window_end_at, t.edit_seq from public.trips as t where t.id = pg_temp.mon();
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at)
values (pg_temp.mon(), 1, 'pickup', pg_temp.uid('U-CXL'), 'a3300000-0000-4000-8000-0000000000e3', 'SRID=4326;POINT(35.6176 33.9708)',
  'Jounieh', pg_temp.at('2027-06-28 07:45'), pg_temp.at('2027-06-28 07:45'));
update public.trips set seats_booked = 1 where id = pg_temp.mon();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run('2027-06-28 05:30');
select is((select array_agg(st.label || ' ' || st.seq order by st.seq) from public.trip_stops as st where st.trip_id = pg_temp.mon()),
  array['Kaslik 0', 'Zouk Mosbeh 1', 'Jounieh 2', 'CST Mar Roukoz 3'], 'the 07:35 pickup goes before the 07:45 one, the campus stop last');
rollback to savepoint stop_order;

-- 8d. A trip the driver moved is not the occurrence the passenger's seat is for: no booking, new or earlier made.
savepoint moved_trip;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
update public.trips set departure_at = departure_at + interval '5 days', latest_arrival_at = latest_arrival_at + interval '5 days',
  planned_arrival_at = planned_arrival_at + interval '5 days', window_end_at = window_end_at + interval '5 days'
  where id = pg_temp.mon();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run('2027-06-28 05:30');
select is(pg_temp.bk(), '{}'::text[], 'an occurrence moved to another day gets no standing booking');
rollback to savepoint moved_trip;
savepoint moved_time;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
update public.trips set departure_at = departure_at + interval '2 hours', latest_arrival_at = latest_arrival_at + interval '2 hours',
  planned_arrival_at = planned_arrival_at + interval '2 hours', window_end_at = window_end_at + interval '2 hours'
  where id = pg_temp.mon();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run('2027-06-28 05:30');
select is(pg_temp.bk(), '{}'::text[], 'nor an occurrence moved to another time that day');
rollback to savepoint moved_time;

-- 9. Lock order (03 §1.8): the job takes every series it runs, then the trips a catch-up may book onto (level 3), then the user locks
-- of all the drivers and standing passengers of all those series (level 4) in ONE ascending pass: a second series with a lower-id
-- passenger than the first's would otherwise be waited for after the higher one (deadlock with an accept of that pair).
savepoint lock_order;
select pg_temp.reset();
select pg_temp.second_seat(100);
-- A second series of another driver (U-REQ, with the driver's attestation and consent) with U-PIN's standing Monday seat.
insert into public.attestations (user_id, kind, text_version, valid_until)
values (pg_temp.uid('U-REQ'), 'driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '12 months');
insert into public.consents (user_id, purpose, action, text_version) values (pg_temp.uid('U-REQ'), 'live_location', 'grant', 'live_location@v2');
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || jsonb_build_object('id', 'a2900000-0000-4000-8000-0000000000e2', 'driver_id', pg_temp.uid('U-REQ')))).*
  from public.trip_series as s where s.id = pg_temp.s1();
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a3700000-0000-4000-8000-0000000000e2', 'a2900000-0000-4000-8000-0000000000e2', pg_temp.uid('U-PIN'), pg_temp.uid('U-REQ'), 1,
  'Dbayeh', 200);
-- The earlier occurrence of S1 (a seat of its own paused, so nothing is booked yet), to see the trip lock first.
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
create extension pgrowlocks with schema extensions;
create temp table trip_modes (trip_id uuid not null, modes text[] not null);
grant all on trip_modes to public;
create temp table lock_log (seq bigserial primary key, id uuid not null);
grant all on lock_log to public;
grant usage on sequence lock_log_seq_seq to public;
create or replace function private.lock_key(p_kind text, p_id uuid) returns bigint
language plpgsql volatile set search_path = ''
as $f$
begin
  if p_kind is null or p_id is null then
    raise exception using errcode = 'XX000', message = 'lock_key_null';
  end if;
  if p_kind = 'user' then
    if not exists (select 1 from pg_temp.lock_log) then
      insert into pg_temp.trip_modes
        select t.id, r.modes from extensions.pgrowlocks('public.trips') as r join public.trips as t on t.ctid = r.locked_row;
    end if;
    insert into pg_temp.lock_log (id) values (p_id);
  end if;
  return ('x' || left(md5(p_kind || ':' || p_id::text), 16))::bit(64)::bigint;
end;
$f$;
select pg_temp.run('2027-06-28 05:30');
select is((select array_agg(f.id order by f.first_seq) from (select l.id, min(l.seq) as first_seq from lock_log as l group by l.id) as f),
  (select array_agg(p.user_id order by p.user_id) from tests.personas as p where p.code in ('U-ACC', 'U-CXL', 'U-DRV', 'U-REQ', 'U-PIN')),
  'the user locks of both series'' drivers and standing passengers come in one ascending pass');
select ok(exists (select 1 from trip_modes as m where m.trip_id = pg_temp.mon() and m.modes && array['For Update']),
  'and the trip a catch-up books onto is held FOR UPDATE before the first user lock (trip level 3 before user level 4)');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed', '2027-06-28 U-CXL confirmed'],
  'the catch-up booked the paused-then-active seats of the first series (the second series'' own seat is on its own trip)');
rollback to savepoint lock_order;

-- 9b. A single series (what resume_trip_series and a new repeat run): the trips are held FOR UPDATE before the first user lock too.
savepoint single_series;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
create extension if not exists pgrowlocks with schema extensions;
create temp table trip_modes (trip_id uuid not null, modes text[] not null);
grant all on trip_modes to public;
create temp table series_modes (series_id uuid not null, modes text[] not null);
grant all on series_modes to public;
create temp table lock_log (seq bigserial primary key, id uuid not null);
grant all on lock_log to public;
grant usage on sequence lock_log_seq_seq to public;
create or replace function private.lock_key(p_kind text, p_id uuid) returns bigint
language plpgsql volatile set search_path = ''
as $f$
begin
  if p_kind = 'user' then
    if not exists (select 1 from pg_temp.lock_log) then
      insert into pg_temp.trip_modes
        select t.id, r.modes from extensions.pgrowlocks('public.trips') as r join public.trips as t on t.ctid = r.locked_row;
      insert into pg_temp.series_modes
        select s.id, r.modes from extensions.pgrowlocks('public.trip_series') as r join public.trip_series as s on s.ctid = r.locked_row;
    end if;
    insert into pg_temp.lock_log (id) values (p_id);
  end if;
  return ('x' || left(md5(p_kind || ':' || p_id::text), 16))::bit(64)::bigint;
end;
$f$;
select private.materialise_series(pg_temp.s1(), pg_temp.at('2027-06-28 05:30'));
select ok(exists (select 1 from trip_modes as m where m.trip_id = pg_temp.mon() and m.modes && array['For Update']),
  'run for one series alone, the trip a catch-up books onto is held FOR UPDATE before the first user lock');
select ok(exists (select 1 from series_modes as m where m.series_id = pg_temp.s1() and m.modes && array['For No Key Update', 'No Key Update'])
    and not exists (select 1 from series_modes as m where m.modes && array['For Update']),
  'and the series row is held FOR NO KEY UPDATE, not FOR UPDATE (a driver''s cancel of a trip needs KEY SHARE on its series)');
rollback to savepoint single_series;

-- 9c. Level 5 (review round 2): the standing passengers' pending requests are held, ascending, before a renewal withdraws one;
-- a request for another day is not withdrawn, yet it is locked by the run.
savepoint request_locks;
select pg_temp.reset();
create extension if not exists pgrowlocks with schema extensions;
select pg_temp.copy_trip('a2800000-0000-4000-8000-000000000001', jsonb_build_object(
  'id', 'a2800000-0000-4000-8000-0000000000e3', 'driver_id', pg_temp.uid('U-CXL'),
  'departure_at', pg_temp.at('2027-06-29 14:00'), 'latest_arrival_at', pg_temp.at('2027-06-29 14:30'),
  'planned_arrival_at', pg_temp.at('2027-06-29 14:22'), 'window_end_at', pg_temp.at('2027-06-29 15:00'),
  'series_id', null, 'occurrence_date', date '2027-06-29', 'seats_booked', 0));
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status, expires_at)
values ('a3100000-0000-4000-8000-0000000000e3', 'request', 'a2800000-0000-4000-8000-0000000000e3', pg_temp.uid('U-ACC'),
  pg_temp.uid('U-CXL'), 'occurrence', 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', pg_temp.at('2027-06-29 13:00'));
-- The driver's attestation is withdrawn, so materialise_series returns before taking any lock itself: what is held is the job's.
update public.attestations set withdrawn_at = now() where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select pg_temp.run();
select is((select r.status::text from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-0000000000e3'), 'pending',
  'a pending request for another day is left alone');
select ok(exists (select 1 from extensions.pgrowlocks('public.ride_requests') as k
    join public.ride_requests as r on r.ctid = k.locked_row
  where r.id = 'a3100000-0000-4000-8000-0000000000e3' and k.modes && array['For Update']),
  'but the job holds it FOR UPDATE, as the level before the renewals');
rollback to savepoint request_locks;
savepoint request_locks_single;
create extension if not exists pgrowlocks with schema extensions;
select pg_temp.copy_trip('a2800000-0000-4000-8000-000000000001', jsonb_build_object(
  'id', 'a2800000-0000-4000-8000-0000000000e3', 'driver_id', pg_temp.uid('U-CXL'),
  'departure_at', pg_temp.at('2027-06-29 14:00'), 'latest_arrival_at', pg_temp.at('2027-06-29 14:30'),
  'planned_arrival_at', pg_temp.at('2027-06-29 14:22'), 'window_end_at', pg_temp.at('2027-06-29 15:00'),
  'series_id', null, 'occurrence_date', date '2027-06-29', 'seats_booked', 0));
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status, expires_at)
values ('a3100000-0000-4000-8000-0000000000e3', 'request', 'a2800000-0000-4000-8000-0000000000e3', pg_temp.uid('U-ACC'),
  pg_temp.uid('U-CXL'), 'occurrence', 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', pg_temp.at('2027-06-29 13:00'));
select pg_temp.reset();
select private.materialise_series(pg_temp.s1(), pg_temp.at('2027-06-28 05:00'));
select ok(exists (select 1 from extensions.pgrowlocks('public.ride_requests') as k
    join public.ride_requests as r on r.ctid = k.locked_row
  where r.id = 'a3100000-0000-4000-8000-0000000000e3' and k.modes && array['For Update']),
  'and so does a run for one series alone');
rollback to savepoint request_locks_single;

-- 9d. Cancel terms: a seat renewed inside the late-cancel window (2 h) is free to cancel until the departure; outside it, normal.
savepoint late_window;
select pg_temp.reset();
select pg_temp.run('2027-06-28 06:00');
select is((select b.free_cancel_until = t.departure_at from public.bookings as b join public.trips as t on t.id = b.trip_id
  where t.id = pg_temp.mon()), true, 'a seat renewed 90 minutes before the departure is free to cancel until it');
rollback to savepoint late_window;

-- 9e. A gap in the stops' seq after a cancellation does not put the new stop before an earlier pickup.
savepoint seq_gap;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s, window_start_at, window_end_at,
  edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e4', t.id, pg_temp.uid('U-CXL'), t.driver_id, 'confirmed', 'Jounieh', 600, t.departure_at,
  t.window_end_at, t.edit_seq from public.trips as t where t.id = pg_temp.mon();
update public.trip_stops set seq = 3 where trip_id = pg_temp.mon() and kind = 'destination';
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at)
values (pg_temp.mon(), 2, 'pickup', pg_temp.uid('U-CXL'), 'a3300000-0000-4000-8000-0000000000e4', 'SRID=4326;POINT(35.6176 33.9708)',
  'Jounieh', pg_temp.at('2027-06-28 07:32'), pg_temp.at('2027-06-28 07:32'));
update public.trips set seats_booked = 1 where id = pg_temp.mon();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run('2027-06-28 05:30');
select is((select array_agg(st.label || ' ' || st.seq order by st.seq) from public.trip_stops as st where st.trip_id = pg_temp.mon()),
  array['Kaslik 0', 'Jounieh 2', 'Zouk Mosbeh 3', 'CST Mar Roukoz 4'], 'with a gap in the seq (a cancelled pickup), the new 07:35 stop still goes after the 07:32 one');
rollback to savepoint seq_gap;

select * from finish();
rollback;
