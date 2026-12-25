-- B29 part 1b, the materialisation job (design 03 §3.2, §6, DL-6, DL-16, TR-1; 02 §6.3.1–§6.3.3; RU-HOL):
-- private.copy_series_route and private.job_materialise_series(p_now), which asks B33's private.user_has_overlap
-- (its own tests are 28-accept's) over each occurrence's window. The job runs at fixed instants of June 2027 (Asia/Beirut, UTC+3), far
-- from the fixture trips T1 and T2, on the fixture series S1 (U-DRV to CST, Monday to Friday at 07:30, by
-- 07:55) and the fixture holidays (every campus on Wed 30 Jun 2027; FXTC on Tue 29 Jun). Fictitious rows only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(70);
set local search_path = "$user", public, extensions;

create function pg_temp.at(p_local text) returns timestamptz
language sql immutable as $$ select p_local::timestamp at time zone 'Asia/Beirut' $$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.s1() returns uuid
language sql immutable as $$ select 'a2900000-0000-4000-8000-000000000001'::uuid $$;
-- A series' occurrences as "date local-departure", in date order.
create function pg_temp.occ(p_series uuid) returns text[]
language sql stable as $$
  select coalesce(array_agg(t.occurrence_date || ' ' || to_char(t.departure_at at time zone 'Asia/Beirut', 'HH24:MI')
    order by t.occurrence_date), '{}')
  from public.trips as t where t.series_id = p_series
$$;
-- A series' exceptions as "date kind", in date order.
create function pg_temp.exc(p_series uuid) returns text[]
language sql stable as $$
  select coalesce(array_agg(x.local_date || ' ' || x.kind order by x.local_date, x.kind), '{}')
  from public.trip_series_exceptions as x where x.series_id = p_series
$$;
-- A run's count and its job_runs error, so a run that makes nothing is told apart from one that failed (review).
-- No row from pg_cron's own run may land between this call and the read of its job_runs row.
lock table private.job_runs in share mode;
create function pg_temp.run(p_now timestamptz) returns text
language plpgsql as $$
declare
  v integer := private.job_materialise_series(p_now);
begin
  return v || ' ' || coalesce((select r.error from private.job_runs as r where r.job = 'materialise-series'
    order by r.id desc limit 1), 'ok');
end;
$$;
create function pg_temp.inbox(p_type text) returns integer
language sql stable as $$
  select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-DRV') and n.type = p_type
$$;

-- 2. The first run on Mon 28 Jun 2027 at 05:00: the horizon ends Mon 5 Jul at 05:00, so Mon 28, Tue 29, Thu 1
-- and Fri 2 are made; Wed 30 is a holiday (RU-HOL), Mon 5 is past the horizon (and S1 skips it).
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 4, 'the first run makes four occurrences');
select is(pg_temp.occ(pg_temp.s1()), array['2027-06-28 07:30', '2027-06-29 07:30', '2027-07-01 07:30', '2027-07-02 07:30'],
  'each weekday inside the horizon, at 07:30 Beirut time; the FXTC closure on Tue 29 does not touch CST (T-CAMP-3)');
select is(pg_temp.exc(pg_temp.s1()), array['2027-06-30 holiday_skip', '2027-07-05 skip'],
  'the holiday is recorded as holiday_skip; the driver''s skip is untouched');
select is((select x.created_by from public.trip_series_exceptions as x
  where x.series_id = pg_temp.s1() and x.kind = 'holiday_skip'), null::uuid, 'a holiday skip is the system''s');
select is((select s.materialised_through from public.trip_series as s where s.id = pg_temp.s1()), date '2027-07-02',
  'materialised_through is the last date made');
select is((select count(*)::int from public.trips as t where t.series_id = pg_temp.s1() and t.status = 'scheduled'
  and t.driver_id = pg_temp.uid('U-DRV') and t.direction = 'to_campus' and t.seats_total = 3
  -- B37: Monday's occurrence carries U-ACC's standing seat (fixture SB1), renewed in the same run; the others stay empty.
  and t.seats_booked = (case when t.occurrence_date = date '2027-06-28' then 1 else 0 end)
  and t.home_label = 'Kaslik' and t.route_version = 1 + t.seats_booked and not t.detached
  and t.campus_id = (select c.id from public.campuses as c where c.code = 'CST')), 4,
  'each is a scheduled trip of the series'' driver, campus, direction, seats and label');
select is((select array_agg(distinct to_char(t.latest_arrival_at at time zone 'Asia/Beirut', 'HH24:MI')
    || ' ' || to_char(t.planned_arrival_at at time zone 'Asia/Beirut', 'HH24:MI')
    || ' ' || to_char(t.window_end_at at time zone 'Asia/Beirut', 'HH24:MI'))
  from public.trips as t where t.series_id = pg_temp.s1()), array['07:55 07:52 08:25'],
  'the promise 07:55, the planned arrival 07:52 (the base route''s 22 min) and the window 30 min after the promise');
select is((select count(*)::int from public.trips as t join public.trip_series as s on s.id = t.series_id
  where t.series_id = pg_temp.s1() and extensions.st_equals(t.home_pin::extensions.geometry, s.home_pin::extensions.geometry)
    and extensions.st_equals(t.route_line::extensions.geometry, s.route_line::extensions.geometry)
    and t.route_distance_m = 20300 and t.route_duration_s = 1320 and t.base_distance_m = 20300
    and t.base_duration_s = 1320
    and t.route_status = (case when t.seats_booked > 0 then 'stale' else 'ready' end)::public.route_status), 4,
  'each carries the series'' pin and base route (copy_series_route)');
select is((select array_agg(distinct concat_ws(' ', st.seq, st.kind, st.label, st.owner_id = pg_temp.uid('U-DRV'),
    to_char(st.planned_eta_at at time zone 'Asia/Beirut', 'HH24:MI'), st.leg_distance_m, st.status))
  from public.trip_stops as st join public.trips as t on t.id = st.trip_id where t.series_id = pg_temp.s1()),
  array['0 origin Kaslik t 07:30 pending', '1 destination CST Mar Roukoz 07:52 20300 pending',
    -- B37: Monday's renewed seat adds the pickup (5 minutes after the departure) and moves the campus stop up one.
    '1 pickup Zouk Mosbeh f 07:35 pending', '2 destination CST Mar Roukoz 07:52 20300 pending'],
  'two stops each, the driver''s pin at 07:30 and the campus at 07:52, and Monday''s standing passenger''s pickup between them');
select is((select count(*)::int from public.trip_stops as st join public.trips as t on t.id = st.trip_id
  join public.campuses as c on c.id = t.campus_id
  where t.series_id = pg_temp.s1() and st.kind = 'destination'
    and extensions.st_equals(st.point::extensions.geometry, c.location::extensions.geometry)), 4,
  'the campus stop is at the campus''s point (03 OQ-9)');
select is(pg_temp.inbox('trip.materialised'), 4, 'the driver gets trip.materialised in-app, once a trip (TR-1)');
select is(pg_temp.inbox('series.holiday_skipped'), 1, 'and series.holiday_skipped once for the holiday');
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('U-DRV')
  and n.type = 'series.holiday_skipped'), jsonb_build_object('series_id', pg_temp.s1(), 'local_date', '2027-06-30'),
  'the skip names the series and the date, no coordinate');
select is((select r.rows || ' ' || coalesce(r.error, 'no error') from private.job_runs as r
  where r.job = 'materialise-series' order by r.id desc limit 1), '4 no error', 'one job_runs row');

-- 3. Idempotent (03 §3.2; B29's done-when): a second run makes nothing and writes nothing new.
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'the same run again makes nothing');
select is(pg_temp.occ(pg_temp.s1()), array['2027-06-28 07:30', '2027-06-29 07:30', '2027-07-01 07:30', '2027-07-02 07:30'],
  'the same rows');
select is(pg_temp.inbox('trip.materialised') + pg_temp.inbox('series.holiday_skipped'), 5, 'and no new notification');
-- Review: a date already made is passed over before the overlap check, or the occurrence conflicts with itself.
select is(pg_temp.exc(pg_temp.s1()), array['2027-06-30 holiday_skip', '2027-07-05 skip'],
  'and no new exception: a date already made is no conflict with itself');
select is(pg_temp.inbox('series.conflict_skipped'), 0, 'so no conflict is told');
-- Three days on, the horizon ends Thu 8 Jul at 05:00: Tue 6 and Wed 7 join; Mon 5 stays skipped.
select is(private.job_materialise_series(pg_temp.at('2027-07-01 05:00')), 2, 'three days on, two more');
select is((pg_temp.occ(pg_temp.s1()))[5:6], array['2027-07-06 07:30', '2027-07-07 07:30'], 'Tue 6 and Wed 7 Jul');
select is(pg_temp.exc(pg_temp.s1()), array['2027-06-30 holiday_skip', '2027-07-05 skip'],
  'the dates already made are passed over');
select is((select s.materialised_through from public.trip_series as s where s.id = pg_temp.s1()), date '2027-07-07',
  'materialised_through moves on');
-- (B37: Monday's renewed booking, and its conversation, go first)
delete from public.conversations where booking_id in (select b.id from public.bookings as b join public.trips as t on t.id = b.trip_id where t.series_id = pg_temp.s1());
delete from public.bookings where trip_id in (select t.id from public.trips as t where t.series_id = pg_temp.s1());
delete from public.trips where series_id = pg_temp.s1();
delete from public.trip_series_exceptions where series_id = pg_temp.s1() and kind <> 'skip';
update public.trip_series set materialised_through = null where id = pg_temp.s1();

-- 4. The lead (DL-16): an occurrence leaving within trip.publish_min_lead (30 min) is not made.
savepoint lead;
select is(private.job_materialise_series(pg_temp.at('2027-06-28 07:01')), 3, 'at 07:01 Monday''s 07:30 is too close');
select is((pg_temp.occ(pg_temp.s1()))[1], '2027-06-29 07:30', 'the first occurrence is Tuesday''s');
rollback to savepoint lead;
-- Review: the edge (03 T-SE-1: departures in (now + lead, now + 7 days]): exactly 30 min ahead is not made.
savepoint lead_edge;
select is(private.job_materialise_series(pg_temp.at('2027-06-28 07:00')), 3, 'at 07:00 Monday''s 07:30 is not made');
rollback to savepoint lead_edge;
savepoint horizon_edge;
delete from public.trip_series_exceptions where series_id = pg_temp.s1() and kind = 'skip';
select is(private.job_materialise_series(pg_temp.at('2027-06-28 07:30')), 4,
  'at 07:30 Monday''s is not made, and next Monday''s 07:30, exactly the horizon, is (T-SE-1)');
select is((pg_temp.occ(pg_temp.s1()))[4], '2027-07-05 07:30', 'Mon 5 Jul');
rollback to savepoint horizon_edge;

-- 5. The driver's own trip (03 §3.2): an overlapping live trip skips the date as conflict_skip.
savepoint conflict;
insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select '2027-06-29', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, pg_temp.at('2027-06-29 08:10'),
  pg_temp.at('2027-06-29 08:40'), pg_temp.at('2027-06-29 08:32'), pg_temp.at('2027-06-29 09:10'), 2
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 3, 'a one-off trip at 08:10 on Tuesday blocks it');
select is(pg_temp.exc(pg_temp.s1()), array['2027-06-29 conflict_skip', '2027-06-30 holiday_skip', '2027-07-05 skip'],
  'recorded as conflict_skip');
select is(pg_temp.inbox('series.conflict_skipped'), 1, 'and the driver is told once, in-app');
rollback to savepoint conflict;
-- The occurrence's whole window counts (to 08:25, the range trips_no_overlap holds, 02 §6.3.3): a trip of the
-- driver leaving at 08:24 meets no drive of S1's 07:30 occurrence (planned 07:52), yet blocks it.
savepoint exclusion;
insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select '2027-06-29', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, pg_temp.at('2027-06-29 08:24'),
  pg_temp.at('2027-06-29 08:55'), pg_temp.at('2027-06-29 08:46'), pg_temp.at('2027-06-29 09:25'), 2
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 3, 'yet Tuesday is not made');
select is(pg_temp.exc(pg_temp.s1()), array['2027-06-29 conflict_skip', '2027-06-30 holiday_skip', '2027-07-05 skip'],
  'recorded as conflict_skip');
rollback to savepoint exclusion;

-- B33: the driver's own live seat as a passenger, on another member's trip, blocks the date too (DL-18); a
-- cancelled seat does not.
savepoint seat;
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total)
select 'a2900000-0000-4000-8000-0000000000f1', '2027-07-01', p.user_id, t.campus_id, t.direction, t.home_pin,
  t.home_label, pg_temp.at('2027-07-01 07:20'), pg_temp.at('2027-07-01 07:58'), pg_temp.at('2027-07-01 07:50'),
  pg_temp.at('2027-07-01 08:28'), 3
from public.trips as t cross join tests.personas as p
where t.id = 'a2800000-0000-4000-8000-000000000001' and p.code = 'U-ACC';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select 'a2900000-0000-4000-8000-0000000000f2', t.id, pg_temp.uid('U-DRV'), t.driver_id, 'confirmed', 'Kaslik',
  t.departure_at, t.window_end_at, pg_temp.at('2027-06-27 12:00'), t.edit_seq
from public.trips as t where t.id = 'a2900000-0000-4000-8000-0000000000f1';
savepoint seat_cancelled;
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = pg_temp.at('2027-06-27 13:00')
where id = 'a2900000-0000-4000-8000-0000000000f2';
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 4, 'a cancelled seat blocks nothing');
rollback to savepoint seat_cancelled;
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 3,
  'the driver''s confirmed seat on Thursday at 07:20 blocks Thursday''s occurrence');
select is(pg_temp.exc(pg_temp.s1()), array['2027-06-30 holiday_skip', '2027-07-01 conflict_skip', '2027-07-05 skip'],
  'recorded as conflict_skip');
rollback to savepoint seat;

-- 6. Holidays (RU-HOL): skip_holidays false, or a holiday_override, drives on the holiday.
savepoint holidays;
update public.trip_series set skip_holidays = false where id = pg_temp.s1();
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 5, 'with skip_holidays false, Wed 30 is made');
rollback to savepoint holidays;
savepoint override;
insert into public.trip_series_exceptions (series_id, local_date, kind) values (pg_temp.s1(), '2027-06-30', 'holiday_override');
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 5, 'a holiday_override drives on the holiday');
select is(pg_temp.exc(pg_temp.s1()), array['2027-06-30 holiday_override', '2027-07-05 skip'], 'with no holiday_skip');
rollback to savepoint override;

-- 7. The series' state (SE-3, SE-4): a pause whose date has come resumes; a pause still running, an open pause
-- and an ended series make nothing; ends_on bounds the dates and, once passed, ends the series.
savepoint paused_past;
update public.trip_series set status = 'paused', paused_until = '2027-06-28' where id = pg_temp.s1();
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 4, 'a pause until today resumes and makes');
select is((select s.status || ' ' || coalesce(s.paused_until::text, 'none') from public.trip_series as s
  where s.id = pg_temp.s1()), 'active none', 'the series is active again (SE-3)');
rollback to savepoint paused_past;
savepoint paused_future;
update public.trip_series set status = 'paused', paused_until = '2027-06-29' where id = pg_temp.s1();
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'a pause until tomorrow makes nothing');
update public.trip_series set paused_until = null where id = pg_temp.s1();
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'nor does an open pause');
update public.trip_series set status = 'ended', ended_at = now() where id = pg_temp.s1();
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'nor an ended series');
rollback to savepoint paused_future;
savepoint ends_on;
update public.trip_series set ends_on = '2027-07-01' where id = pg_temp.s1();
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 3, 'with ends_on Thu 1 Jul, three are made');
select is(pg_temp.occ(pg_temp.s1()), array['2027-06-28 07:30', '2027-06-29 07:30', '2027-07-01 07:30'],
  'ends_on is the last date made');
update public.trip_series set ends_on = '2027-07-04' where id = pg_temp.s1();
select is(pg_temp.run(pg_temp.at('2027-07-05 05:00')), '0 ok', 'once ends_on has passed nothing is made');
select is((select s.status || ' ' || (s.ended_at = pg_temp.at('2027-07-05 05:00'))::text from public.trip_series as s
  where s.id = pg_temp.s1()), 'ended true', 'and the series ends at p_now (SE-4)');
rollback to savepoint ends_on;
savepoint starts_on;
update public.trip_series set starts_on = '2027-07-01' where id = pg_temp.s1();
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 2, 'starts_on Thu 1 Jul is the first date made');
rollback to savepoint starts_on;

-- 8. Fails closed: a driver who may not drive now, or a closed campus, gets no occurrence (03 §1.2, DL-18).
savepoint suspended;
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-07-30 00:00')
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'a suspended driver''s series makes nothing');
rollback to savepoint suspended;
savepoint attestation;
update public.attestations set withdrawn_at = now() where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'nor one whose driver attestation is withdrawn');
rollback to savepoint attestation;
-- Review round 1 (B29 rebuild): the live-location consent publish_trip asks (B28, the student's "Keep 8 Oct
-- rule") is asked again at each run: a withdrawn consent, or a newer notice not yet accepted, makes nothing.
savepoint consent;
insert into public.consents (user_id, purpose, action, text_version)
select pg_temp.uid('U-DRV'), 'live_location', 'withdraw', 'live_location@v2';
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'nor one whose driver withdrew the live-location consent');
rollback to savepoint consent;
savepoint closed;
update public.campuses set active = false where code = 'CST';
select is(pg_temp.run(pg_temp.at('2027-06-28 05:00')), '0 ok', 'nor one to a closed campus');
rollback to savepoint closed;

-- Review round 1: nothing depends on the session's time zone (CLAUDE.md; 03 §1.5).
savepoint session_zone;
set local timezone = 'Pacific/Kiritimati';
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 4, 'under a UTC+14 session, the same four');
select is(pg_temp.occ(pg_temp.s1()), array['2027-06-28 07:30', '2027-06-29 07:30', '2027-07-01 07:30', '2027-07-02 07:30'],
  'on the same dates at 07:30 Beirut time');
rollback to savepoint session_zone;

-- 9. DST (03 §1.5, DL-6; RU-DST's job part): Lebanon moves to UTC+3 on Sun 28 Mar 2027; every occurrence keeps
-- 07:30 Beirut time, so the instant moves an hour.
savepoint dst;
select is(private.job_materialise_series(pg_temp.at('2027-03-24 05:00')), 5, 'the week of the change: five occurrences');
select is((select array_agg(to_char(t.departure_at at time zone 'UTC', 'MM-DD HH24:MI') order by t.departure_at)
  from public.trips as t where t.series_id = pg_temp.s1()),
  array['03-24 05:30', '03-25 05:30', '03-26 05:30', '03-29 04:30', '03-30 04:30'],
  'at 07:30 Beirut time, 05:30 UTC before the change and 04:30 after');
rollback to savepoint dst;
-- Review (second model): nothing depends on the session's time zone. Under Asia/Beirut a date series stepped by
-- an interval lands on 01:00 after the change and loses the week's last date; the October change too.
savepoint dst_beirut;
set local timezone = 'Asia/Beirut';
select is(private.job_materialise_series(pg_temp.at('2027-03-24 08:00')), 5,
  'a Beirut session at 08:00 Wednesday: Thu 25 to Wed 31 Mar, five');
select is((select max(t.occurrence_date) from public.trips as t where t.series_id = pg_temp.s1()), date '2027-03-31',
  'Wed 31 Mar, the horizon''s own date (its 07:30 before the horizon''s 09:00), is kept');
rollback to savepoint dst_beirut;
savepoint dst_october;
set local timezone = 'Asia/Beirut';
select is(private.job_materialise_series(pg_temp.at('2027-10-27 05:00')), 5,
  'the week of the October change (Sun 31 Oct 2027) makes five too');
select is((select array_agg(to_char(t.departure_at at time zone 'UTC', 'MM-DD HH24:MI') order by t.departure_at)
  from public.trips as t where t.series_id = pg_temp.s1()),
  array['10-27 04:30', '10-28 04:30', '10-29 04:30', '11-01 05:30', '11-02 05:30'],
  'at 07:30 Beirut time, 04:30 UTC before the change and 05:30 after');
rollback to savepoint dst_october;

-- 10. One failing series does not stop the others: its own dates roll back, the run goes on and says so.
savepoint isolation;
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on)
select 'a2900000-0000-4000-8000-000000000004', s.driver_id, s.campus_id, s.direction, s.home_pin, s.home_label, '{1,2,3,4,5}',
  '17:00', '17:40', 2, s.starts_on from public.trip_series as s where s.id = pg_temp.s1();
create function tests.refuse_series_4() returns trigger language plpgsql as $$
begin
  if new.series_id = 'a2900000-0000-4000-8000-000000000004' then
    raise exception using errcode = 'P0001', message = 'planted';
  end if;
  return new;
end;
$$;
create trigger refuse_series_4 before insert on public.trips for each row execute function tests.refuse_series_4();
select is(private.job_materialise_series(pg_temp.at('2027-06-28 05:00')), 4, 'S1''s four are made');
select is(pg_temp.occ('a2900000-0000-4000-8000-000000000004'), '{}'::text[], 'the failing series has none');
select is((select r.error from private.job_runs as r where r.job = 'materialise-series' order by r.id desc limit 1),
  'a2900000-0000-4000-8000-000000000004: P0001', 'the run records the series and the SQLSTATE only');
rollback to savepoint isolation;

-- 10b. job_runs.error is capped at 1000 characters (02): with 30 failing series the run still commits, keeps
-- the good series' dates, names whole entries only and counts the rest.
savepoint many_failures;
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on)
select ('a2900000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, s.driver_id, s.campus_id, s.direction,
  s.home_pin, s.home_label, '{1,2,3,4,5}', '17:00', '17:40', 2, s.starts_on
from public.trip_series as s, generate_series(1, 30) as n where s.id = pg_temp.s1();
create function tests.refuse_many_series() returns trigger language plpgsql as $$
begin
  if new.series_id::text like 'a2900000-0000-4000-8000-0000000001%' then
    raise exception using errcode = 'P0001', message = 'planted';
  end if;
  return new;
end;
$$;
create trigger refuse_many_series before insert on public.trips
  for each row execute function tests.refuse_many_series();
select lives_ok($q$ select private.job_materialise_series(pg_temp.at('2027-06-28 05:00')) $q$,
  '30 failing series do not fail the run');
select is(cardinality(pg_temp.occ(pg_temp.s1())), 4, 'the good series keeps its four dates');
select is((select r.error from private.job_runs as r where r.job = 'materialise-series' order by r.id desc limit 1),
  (select string_agg('a2900000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0') || ': P0001', '; ' order by n)
    from generate_series(1, 20) as n) || '; +10 more', 'the first 20 failures are named, the rest counted');
select is((select r.rows from private.job_runs as r where r.job = 'materialise-series' order by r.id desc limit 1),
  4, 'and the run finishes with its count');
rollback to savepoint many_failures;

-- 11. The schedule (03 §6): hourly at :05, UTC.
select is((select j.schedule || ' ' || j.command from cron.job as j where j.jobname = 'materialise-series'),
  '5 * * * * select private.job_materialise_series(now())', 'materialise-series runs at :05 every hour');

-- 12. The job locks a series without holding back the key-share locks its trips and bookings take (issue 785).
select ok((select p.prosrc ~ 'for no key update skip locked' from pg_catalog.pg_proc as p
    where p.oid = 'private.job_materialise_series(timestamptz)'::regprocedure),
  'the job takes FOR NO KEY UPDATE on the series');

select * from finish();
rollback;
