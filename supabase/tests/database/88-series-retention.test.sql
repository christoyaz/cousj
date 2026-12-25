-- B37 part 3c (design 02 §6.4.4, §10.1; 08 §20.7, §20.10): the standing weekly seat's retention and export. An ended seat's
-- pickup point goes 30 days after it ended, the row 12 months after (Beirut calendar months), a live seat is never touched;
-- the history job takes a seat's link off a booking it pseudonymises; the export lists a member's own standing seats, the
-- passenger's pickup beside them, never the passenger to the driver, and not a seat a block hides from the driver.
-- Fictitious people only; everything rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(47);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.pts() returns text
language sql volatile as $$
  select string_agg(s.weekday || ':' || (s.pickup_point is not null)::text, ',' order by s.weekday)
  from public.series_bookings as s where s.id::text like 'a3700000-0000-4000-8000-00000000008%'
$$;

-- Four seats of the fixtures' weekly series, beside the fixtures' own SB1: ended 31 days ago (1), ended 5 days ago (2), ended 13 months ago (3), live (4).
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_point, pickup_label,
  pickup_offset_s, status, ended_reason, ended_at)
select v.id, 'a2900000-0000-4000-8000-000000000001', pg_temp.uid(v.who), pg_temp.uid('U-DRV'), v.wd,
  st_setsrid(st_makepoint(35.5, 33.9), 4326)::geography, 'Corner ' || v.wd, 60, v.st::public.series_booking_status,
  case when v.st = 'ended' then 'series_ended' end, v.ended
from (values
  ('a3700000-0000-4000-8000-000000000081'::uuid, 'U-ACC', 1, 'ended', now() - interval '31 days'),
  ('a3700000-0000-4000-8000-000000000082'::uuid, 'U-CXL', 2, 'ended', now() - interval '5 days'),
  ('a3700000-0000-4000-8000-000000000083'::uuid, 'U-INV', 3, 'ended', now() - interval '13 months'),
  ('a3700000-0000-4000-8000-000000000084'::uuid, 'U-REQ', 4, 'active', null::timestamptz)) as v (id, who, wd, st, ended);

-- A booking that points at the old seat (3) and at the live seat (4).
create temp table bk_ as
select b.id from public.bookings as b order by b.id limit 2;
update public.bookings set series_booking_id = 'a3700000-0000-4000-8000-000000000083'
where id = (select id from bk_ order by id limit 1);
update public.bookings set series_booking_id = 'a3700000-0000-4000-8000-000000000084'
where id = (select id from bk_ order by id desc limit 1);

select is(pg_temp.pts(), '1:true,2:true,3:true,4:true', 'set-up: four seats, each with a pickup point');
select has_function('private', 'job_retention_standing_seats', array['timestamp with time zone'],
  'the standing-seat step exists');

savepoint run1;
select is(private.job_retention_standing_seats(now()), 2, 'one point taken off (31 days), one row deleted (13 months)');
select is(pg_temp.pts(), '1:false,2:true,4:true', 'the 31-day seat has no point, the 5-day seat keeps it, the live one keeps it');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000083'), 0::bigint,
  'the seat ended 13 months ago is deleted');
select is((select series_booking_id from public.bookings where id = (select id from bk_ order by id limit 1)), null,
  'and the booking it renewed no longer points at it');
select is((select series_booking_id from public.bookings where id = (select id from bk_ order by id desc limit 1)),
  'a3700000-0000-4000-8000-000000000084'::uuid, 'a booking of the live seat keeps its link');
select is(private.job_retention_standing_seats(now()), 0, 'a second run finds nothing');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000084'
  and status = 'active' and passenger_id is not null), 1::bigint, 'the live seat is untouched');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000081'
  and passenger_id is not null and driver_id is not null and pickup_label is not null), 1::bigint,
  'a seat in its first year keeps its members and its label');
rollback to savepoint run1;

savepoint later;
select is(private.job_retention_standing_seats(now() + interval '26 days'), 3,
  'later: the 31-day and 5-day seats lose their points, the 13-month one is due');
select is(private.job_retention_standing_seats(now() + interval '26 days'), 0, 'and then nothing');
rollback to savepoint later;

-- The 30 days are 720 hours; the 12 months are Beirut calendar months.
savepoint edge30;
update public.series_bookings set ended_at = now() - interval '720 hours' where id = 'a3700000-0000-4000-8000-000000000082';
select is(private.job_retention_standing_seats(now()), 3, 'ended exactly 720 hours ago is due, with the two others');
rollback to savepoint edge30;
savepoint edge30b;
update public.series_bookings set ended_at = now() - interval '719 hours 59 minutes'
where id = 'a3700000-0000-4000-8000-000000000082';
select is(private.job_retention_standing_seats(now()), 2, 'a minute short of it is not');
rollback to savepoint edge30b;
savepoint edge12;
update public.series_bookings set ended_at = ((now() at time zone 'Asia/Beirut') - interval '12 months') at time zone 'Asia/Beirut'
where id = 'a3700000-0000-4000-8000-000000000081';
select is(private.job_retention_standing_seats(now()), 2, 'ended exactly 12 Beirut months ago: deleted (with the 13-month one: 2, no point left to take)');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000081'), 0::bigint,
  'that seat is gone');
rollback to savepoint edge12;
savepoint edge12b;
update public.series_bookings set ended_at = ((now() at time zone 'Asia/Beirut') - interval '12 months') at time zone 'Asia/Beirut' + interval '1 second'
where id = 'a3700000-0000-4000-8000-000000000081';
select is(private.job_retention_standing_seats(now()), 2, 'a second after it: kept (its point goes, the 13-month row is deleted)');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000081'), 1::bigint,
  'that seat stays');
rollback to savepoint edge12b;

-- A passenger who deleted the account: the row is still due, whatever its ids.
savepoint nopass;
update public.series_bookings set passenger_id = null, driver_id = null where id = 'a3700000-0000-4000-8000-000000000083';
select is(private.job_retention_standing_seats(now()), 2, 'a seat with no member ids is deleted all the same');
rollback to savepoint nopass;

-- The nightly job runs the step and records no error.
savepoint nightly;
select ok(private.job_privacy_retention(now()) >= 2, 'the nightly job counts the step');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1), null,
  'and ends with no error');
select is(pg_temp.pts(), '1:false,2:true,4:true', 'it did the same work');
rollback to savepoint nightly;

-- A failing seat step is caught: the run names the step and the sqlstate only, never the error text (a seat's pickup label, a member).
savepoint seat_failure;
create function private.refuse_seat_delete() returns trigger language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = 'planted: Quai des Pecheurs';
end;
$$;
create trigger refuse_seat_delete before delete on public.series_bookings for each row execute function private.refuse_seat_delete();
select private.job_privacy_retention(now());
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  'retention_standing_seats: P0001', 'a failure names the step and the sqlstate, not the text');
rollback to savepoint seat_failure;

-- The history job: a booking it pseudonymises no longer names a standing seat (that would name the passenger again).
create function pg_temp.t1() returns uuid
language sql immutable as $$ select 'a2800000-0000-4000-8000-000000000001'::uuid $$;
alter table public.trips disable trigger trips_status;
alter table public.bookings disable trigger bookings_status;
alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.ride_requests disable trigger user;
update public.bookings set status = 'completed', completed_at = now()
where trip_id = pg_temp.t1() and status in ('confirmed', 'boarded');
update public.trips set status = 'completed', completed_at = now() where id = pg_temp.t1();
update public.ride_requests set status = 'expired' where trip_id = pg_temp.t1() and status = 'pending';
delete from public.reports
where trip_id = pg_temp.t1() or booking_id in (select id from public.bookings where trip_id = pg_temp.t1());
delete from public.disputes where trip_id = pg_temp.t1();
update public.bookings set series_booking_id = null where trip_id = pg_temp.t1();
update public.bookings set series_booking_id = 'a3700000-0000-4000-8000-000000000084'
where id = (select id from public.bookings where trip_id = pg_temp.t1() order by id limit 1);
select is((select count(series_booking_id) from public.bookings where trip_id = pg_temp.t1()), 1::bigint,
  'set-up: a booking of T1 names the live seat');
-- The seat made from a weekly request of T1 names that request, and the request's booking names the passenger through it.
update public.series_bookings set created_from_request_id = (select q.id from public.ride_requests as q
  where q.trip_id = pg_temp.t1() order by q.id limit 1) where id = 'a3700000-0000-4000-8000-000000000084';
select is((select count(*) from public.series_bookings as sb join public.ride_requests as q on q.id = sb.created_from_request_id
  where q.trip_id = pg_temp.t1()), 1::bigint, 'set-up: the live seat was made from a request of T1');
select is(private.job_pseudonymise_history(now() + interval '12 months 1 day'), 1, 'T1 is due');
select is((select count(series_booking_id) + count(passenger_id) + count(driver_id)
  from public.bookings where trip_id = pg_temp.t1()), 0::bigint, 'its bookings name no member and no standing seat');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000084'
  and passenger_id is not null), 1::bigint, 'the standing seat itself stays');
select is(private.job_pseudonymise_history(now() + interval '12 months 1 day'), 0, 'a second run is empty');
select is((select count(*) from public.series_bookings as sb join public.ride_requests as q on q.id = sb.created_from_request_id
  where q.trip_id = pg_temp.t1()), 0::bigint, 'the seat no longer names the request, so the booking cannot lead to the passenger');
-- A link left on a booking whose ids are already off (the guard of "something is left to take off") is taken off too.
update public.bookings set series_booking_id = 'a3700000-0000-4000-8000-000000000084'
where id = (select id from public.bookings where trip_id = pg_temp.t1() order by id limit 1);
select is(private.job_pseudonymise_history(now() + interval '12 months 1 day'), 1, 'a link alone makes the trip due again');
select is((select count(series_booking_id) from public.bookings where trip_id = pg_temp.t1()), 0::bigint, 'and goes');
-- And a seat link alone brings the trip back, too.
update public.series_bookings set created_from_request_id = (select q.id from public.ride_requests as q
  where q.trip_id = pg_temp.t1() order by q.id limit 1) where id = 'a3700000-0000-4000-8000-000000000084';
select is(private.job_pseudonymise_history(now() + interval '12 months 1 day'), 1, 'a seat''s link to a request alone makes the trip due again');

-- The export: a member's own standing seats.
create function pg_temp.seats(p_code text) returns jsonb
language sql volatile as $$ select private.export_data(pg_temp.uid(p_code)) -> 'standing_seats' $$;
select is(jsonb_array_length(pg_temp.seats('U-REQ')), 1, 'the passenger''s export lists their standing seat');
select is(pg_temp.seats('U-REQ') -> 0 ->> 'as', 'passenger', 'as the passenger');
select is(pg_temp.seats('U-REQ') -> 0 -> 'pickup_point', '[35.5, 33.9]'::jsonb, 'with their own pickup point');
select is(jsonb_array_length(pg_temp.seats('U-DRV')), 5, 'the driver''s export lists the five seats of their series (the fixtures'' and these four)');
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.seats('U-DRV')) as e
  where e ?| array['pickup_point', 'pickup_label', 'pickup_offset_s', 'passenger_id', 'created_from_request_id']),
  'and none of them shows a passenger, a pickup or the request it was made from');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.seats('U-DRV') -> 0) as k),
  array['as', 'campus_code', 'created_at', 'direction', 'ended_at', 'ended_reason', 'series_id', 'standing_seat_id', 'status',
    'updated_at', 'weekday'],
  'the driver''s row has exactly these keys, so nothing about the passenger can be added unseen');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.seats('U-REQ') -> 0) as k),
  array['as', 'campus_code', 'created_at', 'direction', 'ended_at', 'ended_reason', 'pickup_label', 'pickup_offset_s',
    'pickup_point', 'series_id', 'standing_seat_id', 'status', 'updated_at', 'weekday'],
  'the passenger''s row has exactly these keys: the seat and their own pickup');
select is(jsonb_array_length(pg_temp.seats('U-UNR')), 0, 'an outsider''s export has none');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'));
select is(jsonb_array_length(pg_temp.seats('U-DRV')), 4, 'a block hides that passenger''s seat from the driver''s export');
select is(jsonb_array_length(pg_temp.seats('U-REQ')), 1, 'but not from the passenger''s own');
delete from public.blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'));
select is(jsonb_array_length(pg_temp.seats('U-DRV')), 4, 'a block the driver made hides it the same way');

-- 12 Beirut calendar months are calendar months in Beirut's clock, not 365 days and not UTC: a leap day, and a Beirut clock change.
savepoint calendar_months;
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s, status,
  ended_reason, ended_at)
values
  ('a3700000-0000-4000-8000-000000000091', 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'), 5,
    'Leap', 60, 'ended', 'series_ended', timestamptz '2027-02-28 11:00:00+00'),
  ('a3700000-0000-4000-8000-000000000092', 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'), 6,
    'Leap, just over', 60, 'ended', 'series_ended', timestamptz '2027-02-28 09:00:00+00');
-- 29 Feb 2028 12:00 Beirut is 28 Feb 2027 12:00 a year before (10:00 UTC both): 11:00 UTC is still inside the year, 09:00 is past it
-- (a 365-day cutoff would take the first one too).
select private.job_retention_standing_seats(timestamptz '2028-02-29 10:00:00+00');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000091'), 1::bigint,
  'a seat ended 12 months less an hour before (over a leap day) is kept');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000092'), 0::bigint,
  'and one ended an hour past the 12 months is deleted');
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s, status,
  ended_reason, ended_at)
values
  ('a3700000-0000-4000-8000-000000000093', 'a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'), 7,
    'Clock change', 60, 'ended', 'series_ended', timestamptz '2026-03-28 12:30:00+00');
-- 28 Mar 2027 15:00 Beirut (summer time) is 28 Mar 2026 15:00 Beirut on winter time, which is 13:00 UTC; a UTC cutoff would be 12:00.
select private.job_retention_standing_seats(timestamptz '2027-03-28 12:00:00+00');
select is((select count(*) from public.series_bookings where id = 'a3700000-0000-4000-8000-000000000093'), 0::bigint,
  'the months are counted on Beirut''s clock (a seat ended at 12:30 UTC across the clock change is past them)');
rollback to savepoint calendar_months;

select * from finish();
rollback;
