-- B29 series reads (design 05 M12, M33): list_my_series, the weekly trips a member drives and the weekly seats
-- they hold, and get_trip_series, the driver's rule with the dates of the next 7 days and the standing passengers.
-- Who may call each is the generated matrix; this file proves the rules. Fictitious people only; all rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(19);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.s1() returns uuid language sql immutable as $$ select 'a2900000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.sb() returns uuid language sql immutable as $$ select 'a3700000-0000-4000-8000-000000000001'::uuid $$;
-- Runs p_sql as a persona and gives its jsonb answer, then takes the role back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.mine(p_code text) returns jsonb language sql as $$
  select pg_temp.call(p_code, 'select public.list_my_series()')
$$;
create function pg_temp.one() returns jsonb language sql as $$
  select pg_temp.call('U-DRV', format('select public.get_trip_series(%L)', pg_temp.s1()))
$$;
-- Today in Beirut, and the dates of the next 7 days that S1 (every day, for this file) runs on.
create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date $$;

-- S1 on every day of the week, so the 7 days are all series dates, whatever today is; no holiday of the seed's.
update public.trip_series set weekdays = '{1,2,3,4,5,6,7}' where id = pg_temp.s1();
delete from public.holidays where local_date between pg_temp.today() and pg_temp.today() + 7;

-- 1. list_my_series
select is((select jsonb_agg(x ->> 'id') from jsonb_array_elements(pg_temp.mine('U-DRV') -> 'driving') as x),
  jsonb_build_array(pg_temp.s1()), 'the driver sees their weekly trip');
select is((select x - 'campus' from jsonb_array_elements(pg_temp.mine('U-DRV') -> 'driving') as x),
  jsonb_build_object('id', pg_temp.s1(), 'direction', 'to_campus', 'home_label', 'Kaslik',
    'weekdays', '[1,2,3,4,5,6,7]'::jsonb, 'local_departure_time', '07:30', 'local_latest_arrival_time', '07:55',
    'tz', 'Asia/Beirut', 'seats_total', 3, 'status', 'active', 'paused_until', null, 'ends_on', null),
  'with its rule and no coordinate');
select is(pg_temp.mine('U-DRV') -> 'riding', '[]'::jsonb, 'and no seat of their own');
select is((select jsonb_build_object('id', x -> 'series_booking_id', 'weekday', x -> 'weekday',
    'pickup', x -> 'pickup_label', 'driver', x -> 'member' ->> 'last_name', 'time', x -> 'series' ->> 'local_departure_time')
    from jsonb_array_elements(pg_temp.mine('U-ACC') -> 'riding') as x),
  jsonb_build_object('id', pg_temp.sb(), 'weekday', 1, 'pickup', 'Zouk Mosbeh', 'driver', 'Haddad', 'time', '07:30'),
  'the passenger sees their standing seat and who drives');
select ok(not (pg_temp.mine('U-ACC') -> 'riding' -> 0 -> 'series') ?| array['home_label', 'seats_total', 'weekdays'],
  'and nothing of the driver''s own rule: no home, seats or other days');

-- 2. get_trip_series
select is(pg_temp.one() - array['campus', 'next', 'passengers', 'weekdays', 'edit_seq'],
  jsonb_build_object('id', pg_temp.s1(), 'direction', 'to_campus', 'home_label', 'Kaslik',
    'local_departure_time', '07:30', 'local_latest_arrival_time', '07:55', 'tz', 'Asia/Beirut', 'seats_total', 3,
    'status', 'active', 'paused_until', null, 'ends_on', null, 'starts_on', '2026-11-30', 'notes', null),
  'the driver reads the rule');
select is((select jsonb_build_object('n', count(*), 'first', min(d ->> 'local_date'), 'last', max(d ->> 'local_date'))
    from jsonb_array_elements(pg_temp.one() -> 'next') as d),
  jsonb_build_object('n', 7, 'first', pg_temp.today()::text, 'last', (pg_temp.today() + 6)::text),
  'and the series dates from today for 7 days');
select is((select jsonb_build_object('n', count(*), 'id', min(p ->> 'series_booking_id'),
    'name', min(p -> 'member' ->> 'last_name')) from jsonb_array_elements(pg_temp.one() -> 'passengers') as p),
  jsonb_build_object('n', 1, 'id', pg_temp.sb(), 'name', 'Khoury'), 'and the standing passengers');

-- 3. a date's state
insert into public.trip_series_exceptions (series_id, local_date, kind, created_by)
values (pg_temp.s1(), pg_temp.today() + 2, 'skip', pg_temp.uid('U-DRV'));
insert into public.holidays (local_date, name, kind) values (pg_temp.today() + 3, 'Fictitious Day', 'university');
update public.trips set series_id = pg_temp.s1(), occurrence_date = pg_temp.today() + 1
where id = 'a2800000-0000-4000-8000-000000000001';
create temp table n as select d ->> 'local_date' as day, d from jsonb_array_elements(pg_temp.one() -> 'next') as d;
select is((select d from n where day = (pg_temp.today() + 1)::text),
  jsonb_build_object('local_date', pg_temp.today() + 1, 'trip_id', 'a2800000-0000-4000-8000-000000000001',
    'status', 'scheduled', 'skipped', null, 'holiday', null), 'a date with its trip');
select is((select d ->> 'skipped' from n where day = (pg_temp.today() + 2)::text), 'skip', 'a skipped date');
select is((select jsonb_build_object('skipped', d -> 'skipped', 'holiday', d -> 'holiday') from n
    where day = (pg_temp.today() + 3)::text),
  '{"skipped": "holiday_skip", "holiday": "Fictitious Day"}'::jsonb, 'a holiday, before the job has seen it');
insert into public.trip_series_exceptions (series_id, local_date, kind, created_by)
values (pg_temp.s1(), pg_temp.today() + 3, 'holiday_override', pg_temp.uid('U-DRV'));
select is((select jsonb_build_object('skipped', d -> 'skipped', 'holiday', d -> 'holiday')
    from jsonb_array_elements(pg_temp.one() -> 'next') as d where d ->> 'local_date' = (pg_temp.today() + 3)::text),
  '{"skipped": null, "holiday": "Fictitious Day"}'::jsonb, 'a holiday the driver drives anyway');

-- 4. blocks, ended rows, other members
create temp table before_block as select pg_temp.uid('U-DRV') as drv, pg_temp.uid('U-ACC') as acc;
insert into public.blocks (blocker_id, blocked_id) select acc, drv from before_block;
select is(pg_temp.one() -> 'passengers', '[]'::jsonb, 'a blocked passenger is not listed to the driver');
select is(pg_temp.mine('U-ACC') -> 'riding', '[]'::jsonb, 'nor the blocked driver''s seat to the passenger');
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC') and blocked_id = pg_temp.uid('U-DRV');
update public.series_bookings set status = 'ended', ended_at = now() where id = pg_temp.sb();
select is(pg_temp.mine('U-ACC') -> 'riding', '[]'::jsonb, 'an ended seat is not listed');
select is(pg_temp.one() -> 'passengers', '[]'::jsonb, 'nor its passenger');
update public.trip_series set status = 'ended', ended_at = now() where id = pg_temp.s1();
select is(pg_temp.mine('U-DRV') -> 'driving', '[]'::jsonb, 'an ended weekly trip is not listed');
select is(pg_temp.one() -> 'next', '[]'::jsonb, 'and has no dates to come');
select matches(tests.call_as('U-ACC', format('select public.get_trip_series(%L)', pg_temp.s1())),
  '^PT[0-9]{3}:not_found$', 'a standing passenger does not read the driver''s rule (they have get_series_booking)');

select * from finish();
rollback;
