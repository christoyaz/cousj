-- B72 part 2b (design 02 §6.11.7, §7.1; 04 §8; 05 M15b): USJ's Impact totals of this semester. They move in whole steps, each
-- kept as a closed day in private.impact_steps, so that two reads never differ by a few people's rides, also when a member
-- deletes its account in between. A step closes only if every member who could ever read the stops of one of its trips (its
-- driver, or anyone with a booking on it, cancelled or not) still has five different passengers in it on trips they were no part of, so nobody can take their own car's
-- rides off a step and be left with fewer. The member's own figures are 83-impact-mine's.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(56);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.community() returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as('U-REQ');
  v := public.get_impact_summary() -> 'community';
  perform set_config('role', 'none', true);
  return v;
end;
$$;
-- T1 once more, as trip p_no, driven by p_driver (nobody the personas know unless given).
create function pg_temp.trip(p_no integer, p_driver uuid default null) returns uuid
language plpgsql as $$
declare
  v_id constant uuid := ('a2800000-0000-4000-8000-0000000007' || lpad(p_no::text, 2, '0'))::uuid;
begin
  set local session_replication_role = replica;
  -- every column but the generated ones
  execute (select pg_catalog.format('insert into public.trips (%1$s) select %1$s from (select (jsonb_populate_record(t, $1)).* '
      'from public.trips as t where t.id = ''a2800000-0000-4000-8000-000000000001'') as x', string_agg(quote_ident(a.attname), ', '))
    from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.trips'::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '')
  using jsonb_build_object('id', v_id, 'series_id', null, 'driver_id', coalesce(p_driver, md5('driver ' || p_no)::uuid));
  set local session_replication_role = origin;
  return v_id;
end;
$$;
create temp table b1 as select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001';
create temp table r1 as select * from public.impact_records where booking_id = 'a3300000-0000-4000-8000-000000000001';
-- A seat of p_passenger on p_trip in p_status, with no record.
create function pg_temp.seat(p_passenger text, p_no integer, p_trip uuid, p_status text) returns uuid
language plpgsql as $$
declare
  v_id constant uuid := ('a3300000-0000-4000-8000-0000000007' || lpad(p_no::text, 2, '0'))::uuid;
begin
  set local session_replication_role = replica;
  insert into public.bookings
  select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object('id', v_id, 'trip_id', p_trip,
    'ride_request_id', null, 'status', p_status, 'pickup_stop_id', null, 'passenger_id', pg_temp.uid(p_passenger),
    'status_before_dispute', case when p_status = 'disputed' then 'completed' end,
    'cancelled_at', case when p_status like 'cancelled%' then '2026-11-08T10:00:00Z' end))).*
  from b1 as b;
  set local session_replication_role = origin;
  return v_id;
end;
$$;
-- B1's record once more, for a completed seat of p_passenger: p_no numbers it, p_at is when it was frozen, p_on the ride's
-- day. It is on a trip of its own unless p_trip names one.
create function pg_temp.more(p_passenger text, p_no integer, p_at timestamptz, p_on date, p_trip uuid default null)
returns void language plpgsql as $$
declare
  v_trip constant uuid := coalesce(p_trip, pg_temp.trip(p_no));
  v_id constant uuid := pg_temp.seat(p_passenger, p_no, v_trip, 'completed');
begin
  set local session_replication_role = replica;
  insert into public.impact_records
  select (jsonb_populate_record(null::public.impact_records, to_jsonb(r) || jsonb_build_object('booking_id', v_id,
    'trip_id', v_trip, 'created_at', p_at, 'occurred_on', p_on))).*
  from r1 as r;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.delete_member(p_code text) returns void
language plpgsql as $$
begin
  update public.profile_private set deletion_requested_at = now() - interval '11 days' where user_id = pg_temp.uid(p_code);
  perform svc.delete_account(pg_temp.uid(p_code), now());
end;
$$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Beirut')::date $$;

-- The fixtures' cancelled seat of U-CXL on T1 goes: it would make U-CXL know T1, and this file plants its own seats in every
-- status (section 7), so that each scenario here holds exactly the people it names.
set local session_replication_role = replica;
delete from public.bookings where id = 'a3300000-0000-4000-8000-000000000002';
set local session_replication_role = origin;

-- 1. The leak, on the real clock and through the real calls: six passengers are published, a seventh rides, then one of the six
-- deletes its account. The totals must not move: a seventh ride in them would be that one person's.
-- The job closes through the day before its run, so on a semester's first day it has no day to close: it then runs at noon of
-- the second day (still the semester that get_impact_summary reads). Any other day this is now().
create function pg_temp.run_at() returns timestamptz language sql stable as $$
  select greatest(now(), (private.semester_start(pg_temp.today()) + 1 + time '12:00') at time zone 'Asia/Beirut') $$;
update public.impact_records set occurred_on = pg_temp.today(), created_at = now() - interval '3 days';
select pg_temp.more(c, n::int, now() - interval '3 days', pg_temp.today())
from unnest(array['U-INV', 'U-PIN', 'U-UNR', 'U-CXL', 'U-BLK']) with ordinality as u (c, n);
select private.job_close_impact_steps(pg_temp.run_at());
select is(pg_temp.community(), 'null'::jsonb, 'flag off: no totals');
update public.app_settings set value = 'true' where key = 'features.pricing';
select pg_temp.more('U-PAST', 6, pg_temp.run_at(), pg_temp.today());
select is(pg_temp.community() -> 'rides', '6'::jsonb, 'six passengers are in the totals, the seventh''s ride of today is not');
create temp table seen as select pg_temp.community() as j;
select pg_temp.delete_member('U-UNR');
select is((select count(*) from public.bookings where id = 'a3300000-0000-4000-8000-000000000703' and passenger_id is null),
  1::bigint, 'one of the six has deleted its account');
select is(pg_temp.community(), (select j from seen), 'the totals have not moved: the seventh passenger''s ride does not show');
select private.job_close_impact_steps(pg_temp.run_at());
select is(pg_temp.community(), (select j from seen), 'nor after the next run of the job');

-- 2. The table holds a semester and a day, nothing else, and nobody reads it.
select is((select string_agg(a.attname || ' ' || a.atttypid::regtype::text, ', ' order by a.attnum) from pg_catalog.pg_attribute as a
    where a.attrelid = 'private.impact_steps'::regclass and a.attnum > 0 and not a.attisdropped),
  'semester date, closed_through date', 'exactly two fields, a semester and a day: no member, no id, no time');
select ok((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'private.impact_steps'::regclass)
  and not exists (select 1 from pg_policies where schemaname = 'private' and tablename = 'impact_steps'), 'row security with no policy');
select is((select count(*) from unnest(array['anon', 'authenticated', 'service_role']) as r (x),
    unnest(array['select', 'insert', 'update', 'delete', 'truncate']) as p (y)
  where has_table_privilege(r.x, 'private.impact_steps', p.y)), 0::bigint, 'no API role can touch it');
select is((select count(*) from unnest(array['anon', 'authenticated', 'service_role']) as r (x),
    unnest(array['private.job_close_impact_steps(timestamptz)', 'private.impact_community(timestamptz)',
      'private.semester_start(date)']) as f (y)
  where has_function_privilege(r.x, f.y, 'execute')), 0::bigint, 'nor run the job or its helpers');
select is(has_table_privilege('authenticated', 'private.impact_totals', 'select'), false, 'members never read the totals view');
select is((select count(*) from cron.job as j where j.jobname = 'impact-steps' and j.schedule = '25 0 * * *'
    and j.command = 'select private.job_close_impact_steps(now())'), 1::bigint, 'the job runs every night, after the Beirut day is over');
select throws_ok($$insert into private.impact_steps values ('2026-10-01', '2026-10-02')$$, '23514', null, 'a semester starts in February or September');
select throws_ok($$insert into private.impact_steps values ('2026-09-01', '2026-08-31')$$, '23514', null, 'a day is not before its semester');

select is(private.semester_start('2026-09-01'), '2026-09-01'::date, 'the first semester starts on 1 September');
select is(private.semester_start('2027-01-31'), '2026-09-01'::date, 'and runs to the end of January');
select is(private.semester_start('2027-02-01'), '2027-02-01'::date, 'the second starts on 1 February');
select is(private.semester_start('2027-08-31'), '2027-02-01'::date, 'and runs to the end of August');

-- 3. The steps, on a fixed clock: November 2026, Beirut is UTC+2.
set local session_replication_role = replica;
delete from public.impact_records where booking_id <> 'a3300000-0000-4000-8000-000000000001';
delete from public.bookings where id::text like 'a3300000-0000-4000-8000-0000000007%';
delete from public.trips where id::text like 'a2800000-0000-4000-8000-0000000007%';
update public.impact_records set occurred_on = '2026-11-09', created_at = '2026-11-10T10:00Z';
delete from private.impact_steps;
set local session_replication_role = origin;
create function pg_temp.run(p_now timestamptz) returns text language sql as $$
  select private.job_close_impact_steps(p_now)::text $$;
create function pg_temp.steps() returns text language sql as $$
  select coalesce(string_agg(s.semester || '>' || s.closed_through, ',' order by s.semester, s.closed_through), '-') from private.impact_steps as s $$;
create function pg_temp.rides(p_now timestamptz) returns text language sql as $$
  select private.impact_community(p_now) ->> 'rides' $$;

select pg_temp.more(c, n::int, '2026-11-10T10:00Z', '2026-11-09')
from unnest(array['U-REQ', 'U-INV', 'U-PIN']) with ordinality as u (c, n);
select pg_temp.more('U-REQ', 4, '2026-11-10T11:00Z', '2026-11-09');
select is(pg_temp.run('2026-11-11T00:25Z') || pg_temp.steps(), '0-', 'five rides of four passengers close no step');
select is(private.impact_community('2026-11-11T00:25Z'), null, 'and the totals are not available, never zero');
select pg_temp.more('U-BLK', 6, '2026-11-10T11:00Z', '2026-11-09'); -- five passengers: a driver could be left with four
select is(pg_temp.run('2026-11-11T12:00Z') || pg_temp.steps(), '0-', 'nor do five passengers, one of them on the reader''s own trip');
select pg_temp.more('U-CXL', 5, '2026-11-11T21:59:59Z', '2026-11-11'); -- 23:59:59 in Beirut
select pg_temp.more('U-CXL', 9, '2026-11-11T12:00Z', '2026-08-31'); -- a ride of last semester
select is(pg_temp.run('2026-11-11T21:59:59Z') || pg_temp.steps(), '0-', 'a sixth passenger today: the day is not over, no step');
select is(pg_temp.run('2026-11-11T22:30Z') || pg_temp.steps(), '0-', 'nor in the first hour after midnight, while a run of that day may still commit');
select is(pg_temp.run('2026-11-12T00:25Z') || pg_temp.steps(), '12026-09-01>2026-11-11', 'the night after, the step closes through that day');
select is(private.impact_community('2026-11-12T08:00Z'),
  '{"rides": 7, "on_board_m": 142100, "co2_g": 26166, "litres_ml": 11144, "money_minor": null}'::jsonb,
  'the totals of this semester up to that day, last semester''s ride left out');
select is(pg_temp.run('2026-11-12T00:25Z') || pg_temp.steps(), '02026-09-01>2026-11-11', 'a second run the same night changes nothing');

select pg_temp.more('MOD', 10, '2026-11-12T08:00Z', '2026-11-12');
select is(pg_temp.run('2026-11-13T00:25Z') || pg_temp.rides('2026-11-13T08:00Z'), '07', 'one more ride: the totals do not move');
-- A deleted passenger, of a closed step or of the open one, never counts towards the floor.
set local session_replication_role = replica;
update public.bookings set passenger_id = null where id in ('a3300000-0000-4000-8000-000000000702', 'a3300000-0000-4000-8000-000000000705');
set local session_replication_role = origin;
select is(pg_temp.run('2026-11-14T00:25Z') || pg_temp.steps() || pg_temp.rides('2026-11-14T08:00Z'), '02026-09-01>2026-11-117',
  'two passengers of the closed step delete their accounts: the published day and the totals stay');
select pg_temp.more(c, 10 + n::int, '2026-11-14T08:00Z', '2026-11-14')
from unnest(array['U-BLK', 'U-PAST', 'U-DRV', 'U-INV', 'U-CXL']) with ordinality as u (c, n);
set local session_replication_role = replica;
update public.bookings set passenger_id = null where id = 'a3300000-0000-4000-8000-000000000710';
set local session_replication_role = origin;
select is(pg_temp.run('2026-11-15T00:25Z') || pg_temp.rides('2026-11-15T08:00Z'), '07',
  'six rides in the open step, one by a deleted member: only five passengers count, it stays open');
select pg_temp.more('U-REQ', 16, '2026-11-15T08:00Z', '2026-11-15');
select is(pg_temp.run('2026-11-16T00:25Z') || pg_temp.steps(), '12026-09-01>2026-11-11,2026-09-01>2026-11-15', 'with a sixth, the next step closes');
select is(pg_temp.rides('2026-11-16T08:00Z'), '14', 'and its seven rides appear together');

-- 4. Money is given only once every ride in the totals has a price (B69).
update public.impact_records set money_saved_minor = 100 where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(private.impact_community('2026-11-16T08:00Z') -> 'money_minor', 'null'::jsonb, 'some rides without a price: no money figure');
update public.impact_records set money_saved_minor = 100;
select is(private.impact_community('2026-11-16T08:00Z') -> 'money_minor', '1400'::jsonb, 'every ride priced: the sum');

-- 5. The next semester starts with nothing, and the past one's days are deleted.
select is(private.impact_community('2027-01-31T21:59Z') ->> 'rides', '14', 'the last evening of the semester still shows it');
select is(private.impact_community('2027-01-31T22:00Z'), null, 'at midnight in Beirut on 1 February the new semester has no totals yet');
select is(pg_temp.run('2027-02-01T00:25Z') || pg_temp.steps(), '0-', 'and the job deletes the past semester''s days');

-- 6. The view, for the console later; and the job's own record.
select results_eq($$select sum(rides)::int, sum(on_board_m)::int, sum(co2_g)::int from private.impact_totals$$,
  $$values (15, 304500, 56070)$$, 'the totals view holds every record, by campus and month');
select is((select r.rows::text || '|' || coalesce(r.error, '-') || '|' || (r.finished_at is not null)::text
  from private.job_runs as r where r.job = 'impact-steps' order by r.id desc limit 1), '0|-|true', 'each run leaves its job_runs row');

-- 7. Nobody can take the rides of the trips they know off a step and be left with fewer than five people's.
create function pg_temp.clear() returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.impact_records;
  delete from public.bookings where id::text like 'a3300000-0000-4000-8000-0000000007%';
  delete from public.trips where id::text like 'a2800000-0000-4000-8000-0000000007%';
  delete from private.impact_steps;
  set local session_replication_role = origin;
end;
$$;
-- Riders 11.. of p_codes, each on a trip of its own, or all on p_trip.
create function pg_temp.ride(p_codes text[], p_from integer, p_trip uuid default null) returns void
language plpgsql as $$
begin
  perform pg_temp.more(u.c, p_from + u.n::integer - 1, '2026-11-10T10:00Z', '2026-11-09', p_trip)
  from unnest(p_codes) with ordinality as u (c, n);
end;
$$;
create function pg_temp.closes() returns text language sql as $$
  select pg_temp.run('2026-11-11T00:25Z') || pg_temp.steps() $$;

-- A full car of four and one outsider: each of the five in the car would be left with the outsider's ride.
select pg_temp.clear();
select pg_temp.ride(array['U-ACC', 'U-INV', 'U-PIN', 'U-REQ'], 1, pg_temp.trip(50));
select pg_temp.ride(array['U-UNR'], 5);
select is(pg_temp.closes(), '0-', 'a full car of four and one outsider close no step');
select pg_temp.ride(array['U-CXL', 'U-BLK', 'U-PAST'], 6);
select is(pg_temp.closes(), '0-', 'nor with four outsiders');
select pg_temp.ride(array['MOD'], 9);
select is(pg_temp.closes(), '12026-09-01>2026-11-10', 'with five outsiders it closes');

-- One rider in two cars, each with another rider: that rider knows three of the seven.
select pg_temp.clear();
select pg_temp.trip(50), pg_temp.trip(51);
select pg_temp.ride(array['U-INV', 'U-ACC'], 1, 'a2800000-0000-4000-8000-000000000750');
select pg_temp.ride(array['U-INV', 'U-PIN'], 3, 'a2800000-0000-4000-8000-000000000751');
select pg_temp.ride(array['U-UNR', 'U-CXL', 'U-BLK', 'U-PAST'], 5);
select is(pg_temp.closes(), '0-', 'a co-passenger across two drivers would be left with four passengers');
select pg_temp.ride(array['MOD'], 9);
select is(pg_temp.closes(), '12026-09-01>2026-11-10', 'with one more outsider it closes');

-- The same for one driver of two trips.
select pg_temp.clear();
select pg_temp.trip(50), pg_temp.trip(51);
update public.trips set driver_id = pg_temp.uid('U-DRV'),
  departure_at = departure_at + n * interval '1 day', latest_arrival_at = latest_arrival_at + n * interval '1 day',
  window_end_at = window_end_at + n * interval '1 day'
from (values ('a2800000-0000-4000-8000-000000000750'::uuid, 10), ('a2800000-0000-4000-8000-000000000751', 11)) as v (trip, n)
where id = v.trip;
select pg_temp.ride(array['U-INV'], 1, 'a2800000-0000-4000-8000-000000000750');
select pg_temp.ride(array['U-PIN'], 2, 'a2800000-0000-4000-8000-000000000751');
select pg_temp.ride(array['U-UNR', 'U-CXL', 'U-BLK', 'U-PAST'], 3);
select is(pg_temp.closes(), '0-', 'a driver of two of the trips would be left with four passengers');

-- Two riders of one car who each ride elsewhere too: nobody who knows that car can take all of either one's rides off.
select pg_temp.clear();
select pg_temp.trip(50);
select pg_temp.ride(array['U-INV', 'U-PIN'], 1, 'a2800000-0000-4000-8000-000000000750');
select pg_temp.ride(array['U-INV'], 3);
select pg_temp.ride(array['U-PIN'], 4);
select pg_temp.ride(array['U-UNR', 'U-CXL', 'U-BLK', 'U-PAST'], 5);
select is(pg_temp.closes(), '12026-09-01>2026-11-10', 'a passenger who also rides elsewhere is not taken off with the reader''s trips');

-- A seat with no ride still lets its holder know the trip: it reads the trip's stops (trip_stops_select,
-- private.rls_trip_passenger), and a cancelled one could read them until it was cancelled.
create function pg_temp.seated(p_status text) returns void
language plpgsql as $$
begin
  perform pg_temp.clear();
  perform pg_temp.ride(array['U-INV', 'U-PIN', 'U-UNR', 'U-CXL', 'U-BLK', 'U-PAST'], 1);
  perform pg_temp.seat('MOD', 21, 'a2800000-0000-4000-8000-000000000701', p_status);
  perform pg_temp.seat('MOD', 22, 'a2800000-0000-4000-8000-000000000702', p_status);
end;
$$;
select pg_temp.seated('no_show');
select is(pg_temp.closes(), '0-', 'a no-show on two of the trips counts as knowing them');
select pg_temp.seated('driver_no_show');
select is(pg_temp.closes(), '0-', 'as does a driver''s no-show');
select pg_temp.seated('disputed');
select is(pg_temp.closes(), '0-', 'and a disputed seat');
select pg_temp.seated('cancelled_by_passenger');
select is(pg_temp.closes(), '0-', 'a seat its passenger cancelled counts too: the stops were read before');
select pg_temp.seated('cancelled_by_driver');
select is(pg_temp.closes(), '0-', 'as does one its driver cancelled');

-- 8. The semester floor in the job: rides of 31 January frozen on 1 February are no part of the new semester, so its one ride
-- is never published alone.
select pg_temp.clear();
select pg_temp.more(c, n::int, '2027-02-01T10:00Z', '2027-01-31')
from unnest(array['U-INV', 'U-PIN', 'U-UNR', 'U-CXL', 'U-BLK']) with ordinality as u (c, n);
select pg_temp.more('U-PAST', 6, '2027-02-01T10:00Z', '2027-02-01');
select is(pg_temp.run('2027-02-02T00:25Z') || pg_temp.steps(), '0-', 'last semester''s rides do not carry the first ride of the new one');
select is(private.impact_community('2027-02-02T08:00Z'), null, 'and it is not published');

-- 9. The closed day is a Beirut day: a record frozen just after midnight there, still the day before in UTC, stays out.
select pg_temp.clear();
select pg_temp.more(c, n::int, '2026-11-15T10:00Z', '2026-11-15')
from unnest(array['U-INV', 'U-PIN', 'U-UNR', 'U-CXL', 'U-BLK', 'U-PAST']) with ordinality as u (c, n);
select is(pg_temp.run('2026-11-16T00:25Z') || pg_temp.steps(), '12026-09-01>2026-11-15', 'the 15th is published');
select pg_temp.more('MOD', 10, '2026-11-15T22:30Z', '2026-11-15'); -- 00:30 on the 16th in Beirut
select is(pg_temp.rides('2026-11-16T08:00Z'), '6', 'a ride frozen at 00:30 Beirut on the 16th is not in it');

-- 10. The job's day is a Beirut day too: the passenger who would make the step, frozen at 00:30 there, counts the night after.
select pg_temp.clear();
select pg_temp.more(c, n::int, '2026-11-15T10:00Z', '2026-11-15')
from unnest(array['U-INV', 'U-PIN', 'U-UNR', 'U-CXL', 'U-BLK']) with ordinality as u (c, n);
select pg_temp.more('U-PAST', 6, '2026-11-15T22:30Z', '2026-11-15'); -- 00:30 on the 16th in Beirut
select is(pg_temp.run('2026-11-16T00:25Z') || pg_temp.steps(), '0-', 'it does not count for the 15th');
select is(pg_temp.run('2026-11-17T00:25Z') || pg_temp.steps(), '12026-09-01>2026-11-16', 'it does for the 16th');
select is((select count(*) from private.job_runs as r where r.job = 'impact-steps' and r.error is not null), 0::bigint, 'and no run failed');
select * from finish();
rollback;
