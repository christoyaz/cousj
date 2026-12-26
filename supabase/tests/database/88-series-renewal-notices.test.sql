-- B37 part 8e-2 (design 03 §3.6 renewal step 2, §3.20; the coordinator's decision of 25 Dec 2026): a week the standing seat's renewal
-- could not book is told in-app, once per seat and date, in words that give no cause: to the passenger (booking.renewal_skipped) and
-- to the driver (series_booking.week_skipped, no name). Nothing is told for a block (the seat is hidden by its policy and a notice
-- would show the block), a day the passenger cancelled or the driver removed, a date the driver skipped or a holiday. The job runs at
-- fixed instants of June 2027 (Asia/Beirut, UTC+3) on the fixture series S1 (U-DRV to CST, Monday to Friday at 07:30) with SB1,
-- U-ACC's standing Monday seat. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(35);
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
  delete from public.notifications where type in ('booking.renewed', 'series_booking.ended', 'booking.renewal_skipped', 'series_booking.week_skipped');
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

-- 1. A full car: one seat left, two standing passengers; U-CXL (picked up first) gets it, U-ACC's week is skipped. Each side is
-- told once: the passenger that the week could not be booked, the driver that one weekly seat was not renewed, without the
-- sentence that the seat is open (the car is full). Again at the same instant and at a later one: no new notice (dedupe).
savepoint full_car;
select pg_temp.reset();
update public.trip_series set seats_total = 1 where id = pg_temp.s1();
select pg_temp.second_seat(100);
select pg_temp.run();
select is(pg_temp.bk(), array['2027-06-28 U-CXL confirmed'], 'set-up: the first pickup gets the only seat');
select is(pg_temp.inbox('U-ACC', 'booking.renewal_skipped'), 1::bigint, 'the passenger left out is told once');
select is(pg_temp.inbox('U-CXL', 'booking.renewal_skipped'), 0::bigint, 'the one who got the seat is not');
select is(pg_temp.inbox('U-DRV', 'series_booking.week_skipped'), 1::bigint, 'the driver is told once, for the seat');
select is((select n.ctx ->> 'seat_open' from public.notifications as n where n.type = 'series_booking.week_skipped'), 'false',
  'a full car: the notice leaves out that the seat is open to others');
select pg_temp.run();
select pg_temp.run('2027-06-28 05:30');
select is(pg_temp.inbox('U-ACC', 'booking.renewal_skipped') + pg_temp.inbox('U-DRV', 'series_booking.week_skipped'), 2::bigint,
  'the job again, now and later: still one notice for each side');
rollback to savepoint full_car;

-- 2. The passenger's own overlapping trip, and a suspended passenger: told, the driver's notice says the seat is open.
savepoint overlap;
select pg_temp.reset();
select pg_temp.copy_trip('a2800000-0000-4000-8000-000000000001', jsonb_build_object(
  'id', 'a2800000-0000-4000-8000-0000000000e1', 'driver_id', pg_temp.uid('U-ACC'),
  'departure_at', pg_temp.at('2027-06-28 07:40'), 'latest_arrival_at', pg_temp.at('2027-06-28 08:10'),
  'planned_arrival_at', pg_temp.at('2027-06-28 08:00'), 'window_end_at', pg_temp.at('2027-06-28 08:40'),
  'series_id', null, 'occurrence_date', date '2027-06-28', 'seats_booked', 0));
select pg_temp.run();
select is(pg_temp.inbox('U-ACC', 'booking.renewal_skipped') || ' ' || pg_temp.inbox('U-DRV', 'series_booking.week_skipped'), '1 1',
  'an overlap: the passenger and the driver are each told once');
select is((select n.ctx ->> 'seat_open' from public.notifications as n where n.type = 'series_booking.week_skipped'), 'true',
  'and the driver''s notice says the seat is open');
rollback to savepoint overlap;
savepoint suspended;
select pg_temp.reset();
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-07-30 00:00')
  where user_id = pg_temp.uid('U-ACC');
select pg_temp.run();
select is(pg_temp.inbox('U-ACC', 'booking.renewal_skipped') || ' ' || pg_temp.inbox('U-DRV', 'series_booking.week_skipped'), '1 1',
  'a suspended passenger: told once, and the driver once, with the same words as for any other cause');
select is((select n.ctx ->> 'seat_open' from public.notifications as n where n.type = 'series_booking.week_skipped'), 'true',
  'the driver''s notice is the one of an overlap');
rollback to savepoint suspended;

-- 2b. The sentence "open to other passengers" is the same for every cause: a suspended passenger's week in a car that is full says
-- no more than an overlap does, and a seat skipped before a later seat fills the car says the car is full.
savepoint suspended_full;
select pg_temp.reset();
update public.trip_series set seats_total = 1 where id = pg_temp.s1();
select pg_temp.second_seat(100);
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-07-30 00:00')
  where user_id = pg_temp.uid('U-ACC');
select pg_temp.run();
select is((select n.ctx ->> 'seat_open' from public.notifications as n where n.type = 'series_booking.week_skipped'), 'false',
  'a suspended passenger''s week in a full car: the driver''s notice does not say the seat is open');
rollback to savepoint suspended_full;
savepoint filled_after;
select pg_temp.reset();
update public.trip_series set seats_total = 1 where id = pg_temp.s1();
select pg_temp.second_seat(400);
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-07-30 00:00')
  where user_id = pg_temp.uid('U-ACC');
select pg_temp.run();
select is(pg_temp.bk(), array['2027-06-28 U-CXL confirmed'], 'set-up: the later seat takes the only seat after the suspended one was tried');
select is((select n.ctx ->> 'seat_open' from public.notifications as n where n.type = 'series_booking.week_skipped'), 'false',
  'and the notice of the earlier seat says what is true when the run ends: the car is full');
rollback to savepoint filled_after;

-- 2c. The notices reach a passenger who blocked the caller (an admin's save of the calendar can be the caller), and the caller's
-- claims are back as they were afterwards.
savepoint blocked_caller;
select pg_temp.reset();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('MOD'));
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-07-30 00:00')
  where user_id = pg_temp.uid('U-ACC');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('MOD'), 'role', 'authenticated')::text, true);
select pg_temp.run();
select is(pg_temp.inbox('U-ACC', 'booking.renewal_skipped'), 1::bigint, 'the passenger who blocked the caller is told');
select is((current_setting('request.jwt.claims', true)::jsonb ->> 'sub'), pg_temp.uid('MOD')::text, 'and the caller''s claims are restored');
select set_config('request.jwt.claims', '', true);
rollback to savepoint blocked_caller;

-- 3. A trip the driver moved to another time that day: not the seat's occurrence; the notice leaves out that the seat is open.
savepoint moved_time;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
update public.trips set departure_at = departure_at + interval '2 hours', latest_arrival_at = latest_arrival_at + interval '2 hours',
  planned_arrival_at = planned_arrival_at + interval '2 hours', window_end_at = window_end_at + interval '2 hours'
  where id = pg_temp.mon();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run('2027-06-28 05:30');
select is(pg_temp.inbox('U-ACC', 'booking.renewal_skipped') || ' ' || pg_temp.inbox('U-DRV', 'series_booking.week_skipped'), '1 1',
  'a moved occurrence: told once each');
select is((select n.ctx ->> 'seat_open' from public.notifications as n where n.type = 'series_booking.week_skipped'), 'false',
  'and the driver''s notice does not say the seat is open (the trip is not running at that time)');
rollback to savepoint moved_time;

-- 4. Nobody is told for a block (either way: the seat is hidden by its policy, and a notice would show the block), for a day the
-- passenger cancelled, a seat the driver removed, a date the driver skipped, a holiday, or a week that was renewed.
savepoint blocked_by_driver;
select pg_temp.reset();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select pg_temp.run();
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a block by the driver: no notice to either side');
rollback to savepoint blocked_by_driver;
savepoint blocked_by_passenger;
select pg_temp.reset();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select pg_temp.run();
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a block by the passenger: no notice either');
rollback to savepoint blocked_by_passenger;
savepoint blocked_and_full;
select pg_temp.reset();
update public.trip_series set seats_total = 1 where id = pg_temp.s1();
select pg_temp.second_seat(100);
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select pg_temp.run();
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a block and a full car together: the block decides, nothing is told');
rollback to savepoint blocked_and_full;
savepoint blocked_and_suspended;
select pg_temp.reset();
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-07-30 00:00')
  where user_id = pg_temp.uid('U-ACC');
select pg_temp.run();
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a block and a suspension together: the block decides, nothing is told');
rollback to savepoint blocked_and_suspended;
savepoint blocked_and_moved;
select pg_temp.reset();
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.run();
update public.trips set departure_at = departure_at + interval '2 hours', latest_arrival_at = latest_arrival_at + interval '2 hours',
  planned_arrival_at = planned_arrival_at + interval '2 hours', window_end_at = window_end_at + interval '2 hours'
  where id = pg_temp.mon();
update public.series_bookings set status = 'active' where id = 'a3700000-0000-4000-8000-000000000001';
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select pg_temp.run('2027-06-28 05:30');
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a block and a moved occurrence together: nothing is told');
rollback to savepoint blocked_and_moved;
savepoint moved_day;
select pg_temp.run();
-- Tuesday's occurrence moved onto Monday, at another time (the occurrence keeps its date): Monday's seat is not told about it.
update public.trips set departure_at = pg_temp.at('2027-06-28 09:00'), latest_arrival_at = pg_temp.at('2027-06-28 09:25'),
  planned_arrival_at = pg_temp.at('2027-06-28 09:22'), window_end_at = pg_temp.at('2027-06-28 10:00')
  where series_id = pg_temp.s1() and occurrence_date = date '2027-06-29';
select is((select to_char(t.departure_at at time zone 'Asia/Beirut', 'YYYY-MM-DD HH24:MI') from public.trips as t
  where t.series_id = pg_temp.s1() and t.occurrence_date = date '2027-06-29'), '2027-06-28 09:00', 'set-up: Tuesday''s occurrence now leaves on Monday at 09:00');
select pg_temp.run('2027-06-28 05:30');
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'an occurrence moved onto another day: its date''s seats are not told, and nor are the seats of the day it landed on');
rollback to savepoint moved_day;
savepoint cancelled_day;
select pg_temp.run();
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = pg_temp.at('2027-06-28 05:10') where trip_id = pg_temp.mon();
delete from public.notifications where type in ('booking.renewal_skipped', 'series_booking.week_skipped');
select pg_temp.run('2027-06-28 05:30');
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a day the passenger cancelled: no notice');
rollback to savepoint cancelled_day;
savepoint removed_by_driver;
select pg_temp.run();
update public.bookings set status = 'cancelled_by_driver', cancelled_at = pg_temp.at('2027-06-28 05:10') where trip_id = pg_temp.mon();
select pg_temp.run('2027-06-28 05:30');
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a seat the driver removed from that day: no notice');
rollback to savepoint removed_by_driver;
savepoint skipped_date;
select pg_temp.reset();
select pg_temp.run('2027-07-01 05:00');
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a date the driver skipped (5 Jul) makes no trip, so no notice');
rollback to savepoint skipped_date;
savepoint holiday;
select pg_temp.reset();
insert into public.holidays (local_date, campus_id, name, kind) values ('2027-07-19', null, 'Fixture day off', 'usj');
select pg_temp.run('2027-07-15 05:00');
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a holiday makes no trip, so no notice');
rollback to savepoint holiday;
savepoint renewed;
select pg_temp.reset();
select pg_temp.run();
select is((select count(*) from public.notifications as n where n.type in ('booking.renewal_skipped', 'series_booking.week_skipped')), 0::bigint,
  'a week that was renewed: no skip notice');
rollback to savepoint renewed;

-- 5. What the notices carry: ids and the booking-free context only; no name, no passenger id in the driver's.
savepoint contents;
select pg_temp.reset();
update public.trip_series set seats_total = 1 where id = pg_temp.s1();
select pg_temp.second_seat(100);
select pg_temp.run();
select is((select array_agg(k order by k) from public.notifications as n, jsonb_object_keys(n.ctx) as k
    where n.type = 'booking.renewal_skipped'),
  array['campus_id', 'departure_at', 'direction', 'series_booking_id', 'trip_id'], 'the passenger''s notice names the trip, the seat, the campus, the direction and the departure');
select is((select array_agg(k order by k) from public.notifications as n, jsonb_object_keys(n.ctx) as k
    where n.type = 'series_booking.week_skipped'),
  array['campus_id', 'departure_at', 'direction', 'seat_open', 'trip_id'], 'the driver''s names the trip and whether the seat is open, no seat, no passenger');
select is((select count(*) from public.notifications as n where n.type = 'series_booking.week_skipped'
    and n::text like '%' || pg_temp.uid('U-ACC')::text || '%'), 0::bigint, 'and the passenger''s id is nowhere in the driver''s notice');
select is((select count(*) from public.notifications as n where n.type = 'series_booking.week_skipped'
    and n.dedupe_key like '%a3700000-0000-4000-8000-000000000001%'), 0::bigint, 'nor the seat''s id in its dedupe key');
rollback to savepoint contents;

-- 6. The catalogue: the passenger's notice pushes the generic trip update (normal priority), the driver's stays in the app.
select is(private.push_catalogue('booking.renewal_skipped'),
  '{"push": true, "generic_key": "push.trip_update", "priority": "normal"}'::jsonb, 'the passenger''s notice is a normal trip-update push');
select is(private.push_catalogue('series_booking.week_skipped'),
  '{"push": false, "generic_key": null, "priority": "normal"}'::jsonb, 'the driver''s is in-app only');

select * from finish();
rollback;
