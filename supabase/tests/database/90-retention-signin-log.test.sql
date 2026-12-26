-- B43 (design 08 §20.7, 01 §14.1; T-RET-01): the nightly job deletes the sign-in service's log,
-- auth.audit_log_entries, after 30 days (720 hours, whatever the session time zone). A row with no date is deleted too:
-- it can never be shown to be younger than 30 days.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;
-- Daylight saving starts in this zone (and in Beirut) inside the 30 days before p_now.
set local time zone 'Europe/Paris';

delete from auth.audit_log_entries;
create function pg_temp.now_() returns timestamptz language sql immutable as $$ select timestamptz '2027-04-10 12:00+00' $$;
create function pg_temp.entry(p_name text, p_at timestamptz) returns void language sql as $$
  insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
  values (null, gen_random_uuid(), json_build_object('actor_username', p_name || '@net.demo.usj.test'), p_at, '203.0.113.7')
$$;
create function pg_temp.left_() returns text language sql as $$
  select string_agg(split_part(payload ->> 'actor_username', '@', 1), ' ' order by created_at) from auth.audit_log_entries
$$;
select pg_temp.entry('old', pg_temp.now_() - interval '2000 hours'),
  pg_temp.entry('boundary', pg_temp.now_() - interval '720 hours'),
  pg_temp.entry('young', pg_temp.now_() - interval '720 hours' + interval '1 second'),
  pg_temp.entry('new', pg_temp.now_()),
  pg_temp.entry('undated', null);

select is(private.job_retention_signin_log(pg_temp.now_()), 3, 'the old, the 30-day-old and the undated entries go');
select is(pg_temp.left_(), 'young new', 'an entry one second short of 30 days stays');
select is(private.job_retention_signin_log(pg_temp.now_()), 0, 'a second run changes nothing');

-- The nightly job runs it, as the job's owner, past the table's row level security.
select pg_temp.entry('stale', now() - interval '31 days'), pg_temp.entry('today', now());
delete from auth.audit_log_entries where payload ->> 'actor_username' like 'young@%' or payload ->> 'actor_username' like 'new@%';
select private.job_privacy_retention(now());
select is(pg_temp.left_(), 'today', 'the nightly job deletes the old entry');
select is((select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1), null,
  'with no error');

-- This step failing stops no other.
create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'planted'; end $$;
create trigger planted before delete on auth.audit_log_entries for each row execute function pg_temp.refuse();
select pg_temp.entry('stale', now() - interval '31 days');
insert into private.job_runs (job, started_at) values ('old', now() - interval '100 days');
insert into public.holidays (local_date, name, kind)
values ('2020-01-01', 'Fictitious day', (enum_range(null::public.holiday_kind))[1]);
select lives_ok('select private.job_privacy_retention(now())', 'the job still finishes');
select is((select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1),
  'retention_signin_log: P0001', 'and records which step failed');
select is((select count(*)::int from private.job_runs where job = 'old'), 0, 'the audit step still ran');
select is((select count(*)::int from public.holidays where local_date = '2020-01-01'), 0, 'so did the reference step');
select is(pg_temp.left_(), 'stale today', 'the failed step changed nothing');
select * from finish();
rollback;
