-- B37 part 8e (design 03 §3.6 renewal step, DL-8, §3.2 SE-3/SE-4/holidays, §3.17, 02 §6.4.4): the renewal on the dates that make it
-- hard: a date the driver skipped, a holiday, the clock change of 28 Mar 2027 (Asia/Beirut, UTC+2 to UTC+3), a ban and a suspension
-- of the passenger, a series that ended, and the job run twice. S1 (U-DRV to CST, Monday to Friday at 07:30, starts 30 Nov 2026) has
-- SB1, U-ACC's standing Monday seat picked up 5 minutes after the departure; the fixtures skip Mon 5 Jul 2027 and make 30 Jun 2027 a
-- holiday. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(30);
set local search_path = "$user", public, extensions;

create function pg_temp.at(p_local text) returns timestamptz
language sql immutable as $$ select p_local::timestamp at time zone 'Asia/Beirut' $$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.s1() returns uuid
language sql immutable as $$ select 'a2900000-0000-4000-8000-000000000001'::uuid $$;
-- The bookings on S1's trips as "date passenger-code status", in date order.
create function pg_temp.bk() returns text[]
language sql stable as $$
  select coalesce(array_agg(t.occurrence_date || ' ' || p.code || ' ' || b.status order by t.occurrence_date, p.code), '{}')
  from public.bookings as b join public.trips as t on t.id = b.trip_id join tests.personas as p on p.user_id = b.passenger_id
  where t.series_id = pg_temp.s1()
$$;
create function pg_temp.run(p_local text) returns integer
language sql as $$ select private.job_materialise_series(pg_temp.at(p_local)) $$;
create function pg_temp.seat() returns text
language sql stable as $$
  select sb.status::text || coalesce(':' || sb.ended_reason, '') from public.series_bookings as sb where sb.id = 'a3700000-0000-4000-8000-000000000001'
$$;
create function pg_temp.trips_on(p_date date) returns bigint
language sql stable as $$ select count(*) from public.trips as t where t.series_id = pg_temp.s1() and t.occurrence_date = p_date $$;
create function pg_temp.notices(p_code text, p_type text) returns bigint
language sql stable as $$ select count(*) from public.notifications as n where n.user_id = pg_temp.uid(p_code) and n.type = p_type $$;

-- 1. A date the driver skipped (the fixtures skip Mon 5 Jul 2027): no trip, so no booking; the next Monday renews.
savepoint skipped_date;
select pg_temp.run('2027-07-01 05:00');
select is(pg_temp.trips_on(date '2027-07-05'), 0::bigint, 'a date the driver skipped makes no trip');
select is(pg_temp.bk(), '{}'::text[], 'and so no booking for the standing seat');
select is(pg_temp.seat(), 'active', 'the seat stays active');
select pg_temp.run('2027-07-08 05:00');
select is(pg_temp.bk(), array['2027-07-12 U-ACC confirmed'], 'the next Monday is renewed');
rollback to savepoint skipped_date;

-- 2. A holiday on the seat's day: the series skips it (RU-HOL), the seat stays and renews on the Monday after.
savepoint holiday;
insert into public.holidays (local_date, campus_id, name, kind) values ('2027-07-19', null, 'Fixture day off', 'usj');
select pg_temp.run('2027-07-15 05:00');
select is(pg_temp.trips_on(date '2027-07-19'), 0::bigint, 'a holiday on the seat''s day makes no trip');
select is(pg_temp.bk(), '{}'::text[], 'and no booking that day');
select is(pg_temp.seat(), 'active', 'the seat stays active');
select pg_temp.run('2027-07-22 05:00');
select is(pg_temp.bk(), array['2027-07-26 U-ACC confirmed'], 'the Monday after the holiday is renewed');
rollback to savepoint holiday;

-- 3. The clock change (Sun 28 Mar 2027, 00:00 local: UTC+2 to UTC+3): trip and pickup keep their local times on both sides of it,
-- an hour apart in UTC.
savepoint clock_change;
select pg_temp.run(format('2027-03-%s 05:00', d)) from generate_series(20, 29) as d;
select is((select array_agg(x) from unnest(pg_temp.bk()) as x where x like '2027-03-%'),
  array['2027-03-22 U-ACC confirmed', '2027-03-29 U-ACC confirmed'], 'both Mondays around the clock change are renewed');
select is((select array_agg(to_char(t.departure_at at time zone 'Asia/Beirut', 'HH24:MI') || ' ' || to_char(t.departure_at at time zone 'UTC', 'HH24:MI')
    order by t.occurrence_date) from public.trips as t where t.series_id = pg_temp.s1() and t.occurrence_date in (date '2027-03-22', date '2027-03-29')),
  array['07:30 05:30', '07:30 04:30'], 'the trips leave at 07:30 local before and after the change');
select is((select array_agg(to_char(st.planned_eta_at at time zone 'Asia/Beirut', 'HH24:MI') || ' ' || to_char(st.planned_eta_at at time zone 'UTC', 'HH24:MI')
    order by t.occurrence_date)
  from public.trip_stops as st join public.trips as t on t.id = st.trip_id
  where t.series_id = pg_temp.s1() and t.occurrence_date in (date '2027-03-22', date '2027-03-29') and st.kind = 'pickup'),
  array['07:35 05:35', '07:35 04:35'], 'and the pickup stays 5 minutes after, at 07:35 local, on both');
rollback to savepoint clock_change;

-- 4. A ban of the passenger: the seat ends (ended_by_passenger), the booking already made is cancelled by the system, and the
-- Monday after is not renewed.
savepoint ban;
select pg_temp.run('2027-06-24 05:00');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'set-up: the seat is renewed on Mon 28 Jun');
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', pg_temp.at('2027-06-25 09:00'));
select is(pg_temp.seat(), 'ended:ended_by_passenger', 'a ban ends the seat');
select is(pg_temp.bk(), array['2027-06-28 U-ACC cancelled_by_system'], 'and cancels the booking already made');
select pg_temp.run('2027-07-08 05:00');
select is(pg_temp.trips_on(date '2027-07-12'), 1::bigint, 'the next Monday is still made as a trip');
select is(pg_temp.bk(), array['2027-06-28 U-ACC cancelled_by_system'], 'but gets no booking for the seat that has ended');
rollback to savepoint ban;

-- 5. A suspended passenger: the seat stays active and nothing is made or told (the driver must not learn of the suspension); once the
-- suspension is over the next run fills the occurrence made earlier.
savepoint suspension;
update public.profile_private set account_status = 'suspended', suspended_until = pg_temp.at('2027-12-30 00:00') where user_id = pg_temp.uid('U-ACC');
select pg_temp.run('2027-06-24 05:00');
select is(pg_temp.bk(), '{}'::text[], 'a suspended passenger''s seat is not renewed');
select is(pg_temp.notices('U-ACC', 'booking.renewed') + pg_temp.notices('U-DRV', 'booking.renewed') + pg_temp.notices('U-DRV', 'series_booking.ended'),
  0::bigint, 'and nobody is told');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-ACC');
select pg_temp.run('2027-06-25 05:00');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'once the suspension has ended the next run fills the occurrence made earlier');
rollback to savepoint suspension;

-- 6. A series that ended: its seats end with it (the trigger), the booking already made stays, and no more trips are made. The
-- hourly job's SE-4 step ends a series whose ends_on has passed in the same way.
savepoint series_ended;
select pg_temp.run('2027-06-24 05:00');
update public.trip_series set status = 'ended', ended_at = pg_temp.at('2027-06-25 09:00') where id = pg_temp.s1();
select is(pg_temp.seat(), 'ended:series_ended', 'an ended series ends its seats');
select pg_temp.run('2027-07-08 05:00');
select is(pg_temp.trips_on(date '2027-07-12'), 0::bigint, 'and makes no more trips');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'the booking already made is not touched');
rollback to savepoint series_ended;
savepoint ends_on;
update public.trip_series set ends_on = date '2027-06-30' where id = pg_temp.s1();
select pg_temp.run('2027-06-24 05:00');
select pg_temp.run('2027-07-01 05:00');
select is(pg_temp.seat(), 'ended:series_ended', 'a series past its ends_on is ended by the job, and its seat with it');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'with the Monday made before it kept and none after');
rollback to savepoint ends_on;

-- 7. The job twice at the same instant makes nothing the second time: one booking and one notice.
savepoint twice;
select is(pg_temp.run('2027-06-24 05:00') > 0, true, 'the first run makes the occurrences');
select is(pg_temp.run('2027-06-24 05:00'), 0, 'the second run at the same instant makes nothing');
select is(pg_temp.bk(), array['2027-06-28 U-ACC confirmed'], 'there is one booking');
select is(pg_temp.notices('U-ACC', 'booking.renewed'), 1::bigint, 'and one notice');
rollback to savepoint twice;

-- 7b. A member who blocked the caller still gets the notice: an admin's save of the calendar can be the caller, and the notice
-- path drops a notice to a member who blocked the caller.
savepoint blocked_caller;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('MOD'));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('MOD'), 'role', 'authenticated')::text, true);
select pg_temp.run('2027-06-24 05:00');
select set_config('request.jwt.claims', '', true);
select is(pg_temp.notices('U-ACC', 'booking.renewed'), 1::bigint, 'the passenger is told although they blocked the member who made the call');
rollback to savepoint blocked_caller;

-- 8. The renewal is the job's own: no client role can call it.
select is((select array_agg(r.rolname order by r.rolname) from pg_catalog.pg_roles as r
    where r.rolname in ('anon', 'authenticated', 'service_role')
      and has_function_privilege(r.rolname, 'private.renew_series_bookings(uuid, timestamptz, boolean)', 'execute')),
  null::name[], 'no client role can run the renewal');

select * from finish();
rollback;
