-- B37 part 3b (design 03 §3.6 renewal step, DL-8, SB-1, SB-3, §1.8): the standing weekly seats renew in the transaction that
-- materialises the occurrence. The job runs at fixed instants of June 2027 (Asia/Beirut, UTC+3) on the fixture series S1
-- (U-DRV to CST, Monday to Friday at 07:30) with SB1, U-ACC's standing Monday seat picked up 5 minutes after the departure.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(37);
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
rollback to savepoint catch_up;

-- 9. Lock order (03 §1.8 level 4): the job takes the driver's and the standing passengers' user locks in one ascending pass.
savepoint lock_order;
select pg_temp.reset();
select pg_temp.second_seat(100);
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
    insert into pg_temp.lock_log (id) values (p_id);
  end if;
  return ('x' || left(md5(p_kind || ':' || p_id::text), 16))::bit(64)::bigint;
end;
$f$;
select pg_temp.run();
select is((select array_agg(f.id order by f.first_seq) from (select l.id, min(l.seq) as first_seq from lock_log as l group by l.id) as f),
  (select array_agg(p.user_id order by p.user_id) from tests.personas as p where p.code in ('U-ACC', 'U-CXL', 'U-DRV')),
  'the user locks of the driver and both standing passengers come in ascending id order');
rollback to savepoint lock_order;

select * from finish();
rollback;
