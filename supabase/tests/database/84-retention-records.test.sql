-- B43 part 7e (design 02 §10.1; 08 §20.7; T-RET-01): the notification and reliability steps of the nightly
-- privacy-retention job. Notifications: inbox rows after 90 days, finished push rows after 7, push tokens unseen for
-- 90. Reliability: contests 12 months after they were settled, marks older than 12 months; what an open report or
-- contest still needs stays, and the audit page leaves out a deleted contest. Reports and sanctions are in 90.
-- On the fixtures' rows. Fictitious people only.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(33);
set local search_path = "$user", public, extensions;

alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.reliability_events disable trigger user;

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

-- The fixtures' reports are closed: an open one keeps its trip's contests and marks (3).
update public.reports set status = 'dismissed', closed_at = now();

-- 2. Contests 12 months after they were settled, then marks older than 12 months.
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

-- 3. What an open case still needs stays. T1's contest, marks and report; 'late' is 20 months on.
create function pg_temp.cases() returns text
language sql volatile as $$
  select pg_temp.n('public.disputes') || ' ' || pg_temp.n('public.reliability_events')
$$;
create function pg_temp.late() returns text
language plpgsql volatile as $$
begin
  perform private.job_retention_reliability(now() + interval '20 months');
  return pg_temp.cases();
end;
$$;
savepoint needed;
update public.disputes set status = 'withdrawn', updated_at = now(), reliability_event_id = null,
  trip_id = 'a2800000-0000-4000-8000-000000000001';
update public.reliability_events set trip_id = 'a2800000-0000-4000-8000-000000000001';
create temp table c_ as select pg_temp.cases() as kept;
savepoint by_trip;
update public.reports set status = 'open', closed_at = null, booking_id = null,
  trip_id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.late(), (select kept from c_), 'an open report on the trip keeps its contests and marks');
rollback to savepoint by_trip;
update public.reports set status = 'in_review', closed_at = null, trip_id = null,
  booking_id = (select id from public.bookings where trip_id = 'a2800000-0000-4000-8000-000000000001' limit 1);
select is(pg_temp.late(), (select kept from c_), 'so does one naming only a seat on it');
rollback to savepoint by_trip;
-- An open contest keeps every mark and every other contest of its trip, named by it or not.
update public.disputes set status = 'open', reliability_event_id = null;
select is(pg_temp.late(), (select kept from c_), 'an open contest keeps the marks it does not name');
rollback to savepoint by_trip;
insert into public.disputes (subject, trip_id, booking_id, opened_by, opened_role, reason_code, window_ends_at,
  status, updated_at)
select 'interrupted_trip', t.id, null, t.driver_id, 'driver', 'late_not_measured', now(), 'open', now()
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select private.job_retention_reliability(now() + interval '20 months');
select is(pg_temp.cases(), (select split_part(kept, ' ', 1)::int + 1 || ' ' || split_part(kept, ' ', 2) from c_),
  'and the settled contests of its trip');
rollback to savepoint needed;

savepoint young;
update public.disputes set status = 'withdrawn', updated_at = now() - interval '2 years';
select private.job_retention_reliability((select max(created_at) from public.reliability_events)
  + interval '12 months' - interval '1 day');
select ok(pg_temp.n('public.reliability_events') > 0, 'a mark under 12 months old is kept');
rollback to savepoint young;
update public.disputes set status = 'decided', decision = 'uphold', resolved_at = now(),
  updated_at = now() - interval '2 years';
select private.job_retention_reliability(now() + interval '12 months' - interval '1 day');
select ok(pg_temp.n('public.disputes') > 0, 'a decided contest is dated from its decision');
rollback to savepoint young;

-- Push rows: a dead or cancelled one goes, a failed or sending one is still the sender's.
savepoint outbox;
update private.notification_outbox set status = 'dead', created_at = now(), sent_at = null;
select private.job_retention_notifications(now() + interval '169 hours');
select is(pg_temp.n('private.notification_outbox'), 0, 'a dead push row goes');
rollback to savepoint outbox;
update private.notification_outbox set status = 'cancelled', created_at = now(), sent_at = null;
select private.job_retention_notifications(now() + interval '169 hours');
select is(pg_temp.n('private.notification_outbox'), 0, 'a cancelled one too');
rollback to savepoint outbox;
update private.notification_outbox set status = 'failed', created_at = now();
select private.job_retention_notifications(now() + interval '169 hours');
select ok(pg_temp.n('private.notification_outbox') > 0, 'a failed one is still to be retried');
rollback to savepoint outbox;

-- A contest settled lately still names an old mark: the mark stays and the step does not fail.
savepoint named;
update public.disputes set status = 'withdrawn', updated_at = now() + interval '19 months',
  reliability_event_id = (select id from public.reliability_events order by created_at limit 1);
select lives_ok($$select private.job_retention_reliability(now() + interval '20 months')$$,
  'a mark a kept contest names does not fail the step');
select ok(pg_temp.n('public.reliability_events') > 0, 'and stays with it');
rollback to savepoint named;
-- Two settled contests on one trip do not keep each other.
insert into public.disputes (subject, trip_id, booking_id, opened_by, opened_role, reason_code, window_ends_at,
  status, updated_at)
select 'interrupted_trip', d.trip_id, null, t.driver_id, 'driver', 'late_not_measured', now(), 'withdrawn', now()
from public.disputes as d join public.trips as t on t.id = d.trip_id limit 1;
update public.disputes set status = 'withdrawn', updated_at = now();
select private.job_retention_reliability(now() + interval '20 months');
select is(pg_temp.n('public.disputes'), 0, 'settled contests of one trip both go');
rollback to savepoint named;
-- The audit page (06 §9.11) tells who was a party the same way, so every admin gets nothing that names a deleted contest.
create function pg_temp.trail(p_filter jsonb) returns jsonb
language plpgsql volatile as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as('ADM');
  v := public.admin_list_audit(p_filter);
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v -> 'rows';
end;
$$;
savepoint audited;
update public.disputes set status = 'withdrawn', updated_at = now();
insert into private.audit_log (actor_id, actor_kind, action, entity, entity_id, diff)
select p.user_id, 'member', x.action, x.entity, x.entity_id, x.diff
from tests.personas as p, (
  select 'dispute.view' as action, 'dispute' as entity, d.id::text as entity_id, '{}'::jsonb as diff
  from public.disputes as d
  union all
  select 'audit.view', 'audit_log', 'x',
    jsonb_build_object('filter', jsonb_build_object('action', 'contest', 'entity', 'dispute', 'entity_id', d.id))
  from public.disputes as d
  union all
  select 'audit.view', 'audit_log', 'x',
    jsonb_build_object('filter', jsonb_build_object('action', 'unseen-contest', 'entity_id', d.id))
  from public.disputes as d
  union all
  select 'audit.view', 'audit_log', 'x', jsonb_build_object('filter', jsonb_build_object('action', 'browse', 'entity', 'dispute'))
) as x
where p.code = 'MOD';
create function pg_temp.reads(p_action text) returns integer
language sql volatile as $$
  select count(*)::int from jsonb_array_elements(pg_temp.trail('{"action": "audit.view"}')) as e
  where e #>> '{diff,filter,action}' = p_action
$$;
select ok(jsonb_array_length(pg_temp.trail('{"action": "dispute."}')) > 0 and pg_temp.reads('contest') > 0
  and pg_temp.reads('unseen-contest') > 0, 'a contest''s rows and searches are listed while it exists');
select private.job_retention_reliability(now() + interval '13 months');
select is(jsonb_array_length(pg_temp.trail('{"action": "dispute."}')), 0, 'rows of a deleted contest are not listed');
select is(pg_temp.reads('contest'), 0, 'nor another admin''s read of it');
select is(pg_temp.reads('unseen-contest'), 0, 'nor a read naming it without its kind');
select is(pg_temp.reads('browse'), 1, 'a read that names no contest stays listed');
rollback to savepoint audited;

-- 4. The nightly job runs both steps.
update public.disputes set status = 'withdrawn';
select private.job_privacy_retention(now() + interval '20 months');
select is(pg_temp.n('public.notifications') + pg_temp.n('public.disputes'), 0,
  'privacy-retention runs them');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');

-- Marks go at 12 months, so the window they are counted over cannot be longer.
select is((select s.value_schema ->> 'maximum' from public.app_settings as s where s.key = 'reliability.window'), '12',
  'the reliability window is at most 12 months');
select ok(not private.value_matches('13', (select s.value_schema from public.app_settings as s
  where s.key = 'reliability.window')), 'and 13 is refused');

select * from finish();
rollback;
