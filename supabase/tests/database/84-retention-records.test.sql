-- B43 part 7e (design 02 §10.1; 08 §20.7; T-RET-01): three steps of the nightly privacy-retention job.
-- Notifications: inbox rows after 90 days, finished push rows after 7, push tokens unseen for 90. Moderation:
-- closed reports 12 months after closing, sanctions 12 months after they end; a ban that stands stays. Reliability:
-- contests 12 months after they were settled, marks older than 12 months. A row an open report or contest still
-- needs is never deleted. On the fixtures' rows. Fictitious people only.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.moderation_actions disable trigger user;

create function pg_temp.n(p_table text) returns integer
language plpgsql volatile as $$
declare
  v integer;
begin
  execute 'select count(*)::int from ' || p_table into v;
  return v;
end;
$$;

-- 1. Notifications, push rows and tokens.
savepoint note;
select ok(pg_temp.n('public.notifications') > 1 and pg_temp.n('private.notification_outbox') > 0
  and pg_temp.n('public.push_tokens') > 0, 'the fixtures have inbox, outbox and token rows');
update private.notification_outbox set status = 'sent', sent_at = now(), created_at = now();
update public.notifications set created_at = now();
update public.push_tokens set last_seen_at = now();
select is(private.job_retention_notifications(now() + interval '167 hours'), 0, 'nothing before 7 days');
select private.job_retention_notifications(now() + interval '169 hours');
select is(pg_temp.n('private.notification_outbox'), 0, 'a sent push row goes after 7 days');
select ok(pg_temp.n('public.notifications') > 1 and pg_temp.n('public.push_tokens') > 0, 'the rest stays');
select private.job_retention_notifications(now() + interval '2159 hours');
select ok(pg_temp.n('public.notifications') > 1 and pg_temp.n('public.push_tokens') > 0, 'for 90 days');
select private.job_retention_notifications(now() + interval '2161 hours');
select is(pg_temp.n('public.notifications') + pg_temp.n('public.push_tokens'), 0, 'then both go');
rollback to savepoint note;
savepoint waiting;
update private.notification_outbox set status = 'pending', created_at = now();
select private.job_retention_notifications(now() + interval '169 hours');
select ok(pg_temp.n('private.notification_outbox') > 0, 'a push still waiting is kept');
rollback to savepoint waiting;

-- 2. Closed reports, 12 months after closing.
update public.reports set status = 'dismissed', closed_at = now();
update public.disputes set status = 'withdrawn';
create temp table r_ as select pg_temp.n('public.reports') as n, now() + interval '12 months' as due;
select ok((select n > 0 from r_), 'the fixtures have reports');
savepoint reports;
select private.job_retention_moderation((select due from r_) - interval '1 day');
select is(pg_temp.n('public.reports'), (select n from r_), 'kept for 12 months');
select private.job_retention_moderation((select due from r_) + interval '1 day');
select is(pg_temp.n('public.reports'), 0, 'then deleted');
rollback to savepoint reports;
update public.reports set status = 'escalated', closed_at = null;
select private.job_retention_moderation((select due from r_) + interval '400 days');
select is(pg_temp.n('public.reports'), (select n from r_), 'an open one is never deleted');
rollback to savepoint reports;
update public.reports set trip_id = 'a2800000-0000-4000-8000-000000000001';
update public.disputes set status = 'open', trip_id = 'a2800000-0000-4000-8000-000000000001';
select private.job_retention_moderation((select due from r_) + interval '1 day');
select is(pg_temp.n('public.reports'), (select n from r_), 'nor one on a trip with an open contest');
rollback to savepoint reports;

-- 3. Sanctions, 12 months after they end. MA1 is U-SUS's 7-day suspension, MA2 U-BAN's standing ban.
create function pg_temp.actions() returns text
language sql volatile as $$
  select coalesce(string_agg(right(a.id::text, 1), ',' order by a.id), 'none') from public.moderation_actions as a
  where a.id::text like 'a4000000-%'
$$;
savepoint sanctions;
select private.job_retention_moderation(now() + interval '12 months' + interval '6 days');
select is(pg_temp.actions(), '1,2', 'a suspension is kept 12 months after its end');
select private.job_retention_moderation(now() + interval '12 months' + interval '8 days');
select is(pg_temp.actions(), '2', 'then it goes; a ban that stands stays');
select private.job_retention_moderation(now() + interval '20 years');
select is(pg_temp.actions(), '2', 'for as long as it stands');
rollback to savepoint sanctions;
insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, lifts_action_id, reason,
  user_message, created_at)
select 'a4000000-0000-4000-8000-000000000009', a.target_user_id, a.moderator_id, 'lift', now(), a.id,
  'Fictitious appeal upheld.', 'Your account is open again.', now()
from public.moderation_actions as a where a.id = 'a4000000-0000-4000-8000-000000000002';
select private.job_retention_moderation(now() + interval '12 months' - interval '1 day');
select is(pg_temp.actions(), '1,2,9', 'a lifted ban is kept 12 months after the lift');
select private.job_retention_moderation(now() + interval '12 months' + interval '8 days');
select is(pg_temp.actions(), 'none', 'then it goes with its lift');
select throws_ok($$ delete from public.moderation_actions $$, 'PT403', 'forbidden', 'the guard is back on')
  from (values (1)) as one;
rollback to savepoint sanctions;

-- 4. Contests 12 months after they were settled, then marks older than 12 months.
savepoint marks;
update public.disputes set status = 'withdrawn', updated_at = now();
create temp table m_ as select pg_temp.n('public.disputes') as contests, pg_temp.n('public.reliability_events') as marks,
  (select max(created_at) from public.reliability_events) as newest;
select ok((select contests > 0 and marks > 0 from m_), 'the fixtures have both');
select private.job_retention_reliability(now() + interval '12 months' - interval '1 day');
select is(pg_temp.n('public.disputes'), (select contests from m_), 'a contest is kept for 12 months');
update public.disputes set status = 'open';
select private.job_retention_reliability(now() + interval '20 months');
select is(pg_temp.n('public.disputes'), (select contests from m_), 'an open one is never deleted');
select ok(not exists (select 1 from public.disputes as d where d.reliability_event_id is not null
  and not exists (select 1 from public.reliability_events as e where e.id = d.reliability_event_id)),
  'and keeps the mark it names');
update public.disputes set status = 'withdrawn';
select private.job_retention_reliability(now() + interval '20 months');
select is(pg_temp.n('public.disputes') + pg_temp.n('public.reliability_events'), 0, 'settled ones and marks go');
rollback to savepoint marks;

-- 5. The nightly job runs the three steps.
update public.disputes set status = 'withdrawn';
select private.job_privacy_retention(now() + interval '20 months');
select is(pg_temp.n('public.notifications') + pg_temp.n('public.reports') + pg_temp.n('public.disputes'), 0,
  'privacy-retention runs them');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');

select * from finish();
rollback;
