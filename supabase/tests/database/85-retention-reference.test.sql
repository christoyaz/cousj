-- B43 part 7f (design 02 §10.1; 08 §20.7; T-RET-01): the nightly job also drops holidays older than 2 years
-- (Beirut dates) and job runs older than 90 days.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

delete from public.holidays;
delete from private.job_runs;
-- 2027-01-10 22:30 UTC is already 11 January in Beirut.
create function pg_temp.now_() returns timestamptz language sql immutable as $$ select timestamptz '2027-01-10 22:30+00' $$;
insert into public.holidays (local_date, name, kind)
select d::date, 'Fictitious day', (enum_range(null::public.holiday_kind))[1]
from unnest(array['2025-01-10', '2025-01-11', '2027-01-11', '2028-01-01']) as d;
-- A closure of one campus and a failed run age like any other.
update public.holidays set campus_id = (select id from public.campuses order by id limit 1) where local_date = '2025-01-10';
insert into private.job_runs (job, started_at)
values ('old', pg_temp.now_() - interval '2160 hours'), ('young', pg_temp.now_() - interval '2159 hours');
update private.job_runs set error = 'retention_history: P0001' where job = 'old';

select is(private.job_retention_reference(pg_temp.now_()), 1, 'one holiday is older than 2 years');
select is((select string_agg(local_date::text, ' ' order by local_date) from public.holidays),
  '2025-01-11 2027-01-11 2028-01-01', 'by the Beirut date; one exactly 2 years old stays');
select is(private.job_retention_reference(pg_temp.now_()), 0, 'a second run changes nothing');
select is(private.job_retention_audit(pg_temp.now_()), 1, 'one job run is 90 days old');
select is((select string_agg(job, ' ') from private.job_runs), 'young', 'the younger one stays');
select is(private.job_retention_audit(pg_temp.now_()), 0, 'and again nothing');

insert into private.job_runs (job, started_at) values ('old', now() - interval '100 days');
insert into public.holidays (local_date, name, kind)
values ('2020-01-01', 'Fictitious day', (enum_range(null::public.holiday_kind))[1]);
select private.job_privacy_retention(now());
select is((select count(*)::int from private.job_runs where job = 'old'), 0, 'the nightly job runs the audit step');
select is((select count(*)::int from public.holidays where local_date = '2020-01-01'), 0, 'and the reference step');
select is((select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1), null,
  'with no error');
select private.job_privacy_retention(now() + interval '1 year');
select ok(exists (select 1 from private.job_runs where job = 'privacy-retention' and finished_at is not null
  and started_at >= now()), 'a run keeps its own row, however late its clock');
select * from finish();
rollback;
