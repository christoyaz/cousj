-- B72 part 2b (design 02 §6.11.7, §7.1; 04 §8; 05 M15b): USJ's Impact totals of this semester. They move in whole steps of at
-- least five different passengers, each kept as a closed day in private.impact_steps, so that two reads never differ by one
-- person's ride, also when a member deletes its account in between. The member's own figures are 83-impact-mine's.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(37);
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
-- B1's record once more, for a completed seat of p_passenger: p_no numbers it, p_at is when it was frozen, p_on the ride's day.
create function pg_temp.more(p_passenger text, p_no integer, p_at timestamptz, p_on date) returns void
language plpgsql as $$
declare
  v_id constant uuid := ('a3300000-0000-4000-8000-0000000007' || lpad(p_no::text, 2, '0'))::uuid;
begin
  set local session_replication_role = replica;
  insert into public.bookings
  select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object('id', v_id,
    'ride_request_id', null, 'status', 'completed', 'pickup_stop_id', null, 'passenger_id', pg_temp.uid(p_passenger)))).*
  from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001';
  insert into public.impact_records
  select (jsonb_populate_record(null::public.impact_records, to_jsonb(r) || jsonb_build_object('booking_id', v_id,
    'created_at', p_at, 'occurred_on', p_on))).*
  from public.impact_records as r where r.booking_id = 'a3300000-0000-4000-8000-000000000001';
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

-- 1. The leak, on the real clock and through the real calls: five passengers are published, a sixth rides, then one of the five
-- deletes its account. The totals must not move: a sixth ride in them would be that one person's.
update public.impact_records set occurred_on = pg_temp.today(), created_at = now() - interval '3 days';
select pg_temp.more(c, n::int, now() - interval '3 days', pg_temp.today())
from unnest(array['U-INV', 'U-PIN', 'U-UNR', 'U-CXL']) with ordinality as u (c, n);
select private.job_close_impact_steps(now());
select is(pg_temp.community(), 'null'::jsonb, 'flag off: no totals');
update public.app_settings set value = 'true' where key = 'features.pricing';
select pg_temp.more('U-PAST', 6, now(), pg_temp.today());
select is(pg_temp.community() -> 'rides', '5'::jsonb, 'five passengers are in the totals, the sixth''s ride of today is not');
create temp table seen as select pg_temp.community() as j;
select pg_temp.delete_member('U-UNR');
select is((select count(*) from public.bookings where id = 'a3300000-0000-4000-8000-000000000703' and passenger_id is null),
  1::bigint, 'one of the five has deleted its account');
select is(pg_temp.community(), (select j from seen), 'the totals have not moved: the sixth passenger''s ride does not show');
select private.job_close_impact_steps(now());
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
select pg_temp.more('U-CXL', 5, '2026-11-11T21:59:59Z', '2026-11-11'); -- 23:59:59 in Beirut
select pg_temp.more('U-CXL', 9, '2026-11-11T12:00Z', '2026-08-31'); -- a ride of last semester
select is(pg_temp.run('2026-11-11T21:59:59Z') || pg_temp.steps(), '0-', 'a fifth passenger today: the day is not over, no step');
select is(pg_temp.run('2026-11-11T22:30Z') || pg_temp.steps(), '0-', 'nor in the first hour after midnight, while a run of that day may still commit');
select is(pg_temp.run('2026-11-12T00:25Z') || pg_temp.steps(), '12026-09-01>2026-11-11', 'the night after, the step closes through that day');
select is(private.impact_community('2026-11-12T08:00Z'),
  '{"rides": 6, "on_board_m": 121800, "co2_g": 22428, "litres_ml": 9552, "money_minor": null}'::jsonb,
  'the totals of this semester up to that day, last semester''s ride left out');
select is(pg_temp.run('2026-11-12T00:25Z') || pg_temp.steps(), '02026-09-01>2026-11-11', 'a second run the same night changes nothing');

select pg_temp.more('MOD', 10, '2026-11-12T08:00Z', '2026-11-12');
select is(pg_temp.run('2026-11-13T00:25Z') || pg_temp.rides('2026-11-13T08:00Z'), '06', 'one more ride: the totals do not move');
-- A deleted passenger, of a closed step or of the open one, never counts towards the five.
set local session_replication_role = replica;
update public.bookings set passenger_id = null where id in ('a3300000-0000-4000-8000-000000000702', 'a3300000-0000-4000-8000-000000000705');
set local session_replication_role = origin;
select is(pg_temp.run('2026-11-14T00:25Z') || pg_temp.steps() || pg_temp.rides('2026-11-14T08:00Z'), '02026-09-01>2026-11-116',
  'two passengers of the closed step delete their accounts: the published day and the totals stay');
select pg_temp.more(c, 10 + n::int, '2026-11-14T08:00Z', '2026-11-14')
from unnest(array['U-BLK', 'U-PAST', 'U-DRV', 'U-INV']) with ordinality as u (c, n);
set local session_replication_role = replica;
update public.bookings set passenger_id = null where id = 'a3300000-0000-4000-8000-000000000710';
set local session_replication_role = origin;
select is(pg_temp.run('2026-11-15T00:25Z') || pg_temp.rides('2026-11-15T08:00Z'), '06',
  'five rides in the open step, one by a deleted member: only four passengers count, it stays open');
select pg_temp.more('U-REQ', 15, '2026-11-15T08:00Z', '2026-11-15');
select is(pg_temp.run('2026-11-16T00:25Z') || pg_temp.steps(), '12026-09-01>2026-11-11,2026-09-01>2026-11-15', 'with a fifth, the next step closes');
select is(pg_temp.rides('2026-11-16T08:00Z'), '12', 'and its six rides appear together');

-- 4. Money is given only once every ride in the totals has a price (B69).
update public.impact_records set money_saved_minor = 100 where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(private.impact_community('2026-11-16T08:00Z') -> 'money_minor', 'null'::jsonb, 'some rides without a price: no money figure');
update public.impact_records set money_saved_minor = 100;
select is(private.impact_community('2026-11-16T08:00Z') -> 'money_minor', '1200'::jsonb, 'every ride priced: the sum');

-- 5. The next semester starts with nothing, and the past one's days are deleted.
select is(private.impact_community('2027-01-31T21:59Z') ->> 'rides', '12', 'the last evening of the semester still shows it');
select is(private.impact_community('2027-01-31T22:00Z'), null, 'at midnight in Beirut on 1 February the new semester has no totals yet');
select is(pg_temp.run('2027-02-01T00:25Z') || pg_temp.steps(), '0-', 'and the job deletes the past semester''s days');

-- 6. The view, for the console later; and the job's own record.
select results_eq($$select sum(rides)::int, sum(on_board_m)::int, sum(co2_g)::int from private.impact_totals$$,
  $$values (13, 263900, 48594)$$, 'the totals view holds every record, by campus and month');
select is((select r.rows::text || '|' || coalesce(r.error, '-') || '|' || (r.finished_at is not null)::text
  from private.job_runs as r where r.job = 'impact-steps' order by r.id desc limit 1), '0|-|true', 'each run leaves its job_runs row');
select is((select count(*) from private.job_runs as r where r.job = 'impact-steps' and r.error is not null), 0::bigint, 'and none failed');
select * from finish();
rollback;
