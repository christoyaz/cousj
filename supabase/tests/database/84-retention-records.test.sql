-- B43 part 7e (design 02 §10.1; 08 §20.7; T-RET-01): three steps of the nightly privacy-retention job.
-- Notifications: inbox rows after 90 days, finished push rows after 7, push tokens unseen for 90. Moderation:
-- closed reports 12 months after closing, sanctions 12 months after they end; a ban that stands stays. Reliability:
-- contests 12 months after they were settled, marks older than 12 months. A row an open report or contest still
-- needs is never deleted. On the fixtures' rows. Fictitious people only.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(63);
set local search_path = "$user", public, extensions;

alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.moderation_actions disable trigger user;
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
select is(current_setting('cousj.retention_job', true), '', 'the append-only guard is on again');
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

-- 5. What an open case still needs stays. T1's contest, marks and report; 'late' is 20 months on.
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

-- Reports: one naming only a seat whose trip has an open contest; an actioned one; a held chat.
savepoint seat_report;
update public.reports set status = 'actioned', closed_at = now(), trip_id = null, booking_id =
  (select id from public.bookings where trip_id = 'a2800000-0000-4000-8000-000000000001' limit 1),
  conversation_id = null;
update public.disputes set status = 'open', trip_id = 'a2800000-0000-4000-8000-000000000001';
select private.job_retention_moderation(now() + interval '20 months');
select ok(pg_temp.n('public.reports') > 0, 'a report on a contested trip''s seat is kept');
update public.disputes set status = 'withdrawn';
select private.job_retention_moderation(now() + interval '20 months');
select is(pg_temp.n('public.reports'), 0, 'an actioned one goes afterwards');
rollback to savepoint seat_report;
update public.reports set status = 'dismissed', closed_at = now(), trip_id = null, booking_id = null;
update public.disputes set status = 'withdrawn';
update public.conversations set legal_hold = true where id = 'a3500000-0000-4000-8000-000000000001';
update public.reports set conversation_id = 'a3500000-0000-4000-8000-000000000001';
select private.job_retention_moderation(now() + interval '20 months');
select ok(pg_temp.n('public.reports') > 0, 'a report whose held chat still exists waits for the chat to go');
rollback to savepoint seat_report;

-- Sanctions: a warning, a suspension lifted early, and one a reopened report still names.
savepoint other_sanctions;
update public.moderation_actions set action = 'warn', suspend_days = null, ends_at = null, created_at = now()
where id = 'a4000000-0000-4000-8000-000000000001';
select private.job_retention_moderation(now() + interval '12 months' + interval '1 day');
select is(pg_temp.actions(), '2', 'a warning goes 12 months after it was given');
rollback to savepoint other_sanctions;
update public.moderation_actions set ends_at = now() + interval '100 days'
where id = 'a4000000-0000-4000-8000-000000000001';
insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, lifts_action_id, reason,
  user_message, created_at)
select 'a4000000-0000-4000-8000-000000000008', a.target_user_id, a.moderator_id, 'lift', now(), a.id,
  'Fictitious appeal upheld.', 'Your account is open again.', now()
from public.moderation_actions as a where a.id = 'a4000000-0000-4000-8000-000000000001';
select private.job_retention_moderation(now() + interval '12 months' + interval '1 day');
select is(pg_temp.actions(), '2', 'a lifted suspension counts from the lift');
rollback to savepoint other_sanctions;
update public.reports set status = 'in_review', closed_at = null;
update public.moderation_actions set report_ids = (select array_agg(id) from public.reports)
where id = 'a4000000-0000-4000-8000-000000000001';
select private.job_retention_moderation(now() + interval '20 months');
select is(pg_temp.actions(), '1,2', 'a sanction an open report names is kept');
rollback to savepoint other_sanctions;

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
-- A report naming only the trip waits for that trip's contest.
update public.reports set status = 'dismissed', closed_at = now(), booking_id = null, conversation_id = null,
  trip_id = (select trip_id from public.disputes limit 1);
update public.disputes set status = 'open';
select private.job_retention_moderation(now() + interval '20 months');
select ok(pg_temp.n('public.reports') > 0, 'a report on a contested trip is kept');
rollback to savepoint named;

-- A sanction that outlives its report (06 R-11): with the report gone nobody can tell who was a party to it.
create function pg_temp.ban_view() returns text
language plpgsql volatile as $$
declare
  v jsonb;
  v_target constant uuid := (select a.target_user_id from public.moderation_actions as a
    where a.id = 'a4000000-0000-4000-8000-000000000002');
begin
  perform tests.authenticate_as('ADM');
  v := public.admin_get_user(v_target);
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return (v #>> '{sanctions,0,actor}' is null)::text || ' ' || (v #>> '{sanctions,0,reason}' is null)::text;
end;
$$;
savepoint outlived;
update public.moderation_actions set report_ids = (select array_agg(id) from public.reports)
where id = 'a4000000-0000-4000-8000-000000000002';
update public.reports set status = 'dismissed', closed_at = now(), conversation_id = null;
update public.disputes set status = 'withdrawn';
select is(pg_temp.ban_view(), 'false false', 'staff who are not a party read the actor and reason');
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.n('public.reports'), 0, 'the closed report goes and the ban stands');
select is(pg_temp.ban_view(), 'true true', 'and its actor and reason are then withheld from everyone');
rollback to savepoint outlived;

-- The audit page (06 §9.11) tells who was a party the same way, so what names a deleted case is closed to every admin.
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
create function pg_temp.trail_of(p_action text) returns text
language sql volatile as $$
  select string_agg((e ->> 'withheld') || ' ' || (e ->> 'actor' is null)::text || ' ' || (e ->> 'reason' is null)::text, ', ')
  from jsonb_array_elements(pg_temp.trail(jsonb_build_object('action', p_action))) as e
$$;
savepoint audited;
update public.reports set status = 'dismissed', closed_at = now(), conversation_id = null;
update public.disputes set status = 'withdrawn', updated_at = now();
update public.moderation_actions set moderator_id = (select user_id from tests.personas where code = 'MOD'),
  starts_at = now(), report_ids = (select array_agg(id) from public.reports)
where id in ('a4000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000002');
insert into private.audit_log (actor_id, actor_kind, action, entity, entity_id, reason, diff)
select p.user_id, 'member', x.action, x.entity, x.entity_id, x.reason, x.diff
from tests.personas as p, (
  select 'report.create' as action, 'report' as entity, r.id::text as entity_id, null::text as reason, '{}'::jsonb as diff
  from public.reports as r
  union all
  select 'report.conversation_view', 'conversation', 'a fictitious thread', null,
    jsonb_build_object('report_id', r.id) from public.reports as r
  union all
  select 'dispute.view', 'dispute', d.id::text, null, '{}' from public.disputes as d
  union all
  select 'audit.view', 'audit_log', 'x', null, jsonb_build_object('filter',
    jsonb_build_object('entity', 'report', 'entity_id', r.id)) from public.reports as r
  union all
  select 'moderation.' || a.action, 'user', a.target_user_id::text, 'A fictitious reason.', '{}'
  from public.moderation_actions as a
  where a.id in ('a4000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000002')
) as x
where p.code = 'MOD';
select is(pg_temp.trail_of('moderation.ban'), 'false false false', 'an admin who is not a party reads the ban');
select is(pg_temp.trail_of('moderation.suspend'), 'false false false', 'and the suspension');
select ok(pg_temp.trail_of('report.') is not null and pg_temp.trail_of('dispute.') is not null, 'and the case rows');
select private.job_retention_reliability(now() + interval '13 months');
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.trail_of('report.'), null, 'rows naming a deleted report are not listed');
select is(pg_temp.trail_of('dispute.'), null, 'nor rows of a deleted contest');
select is((select count(*) from jsonb_array_elements(pg_temp.trail('{"action": "audit.view"}')) as e
  where e #>> '{diff,filter,entity}' = 'report'), 0::bigint, 'nor another admin''s read of a deleted report');
select is(pg_temp.trail_of('moderation.ban'), 'true true true', 'a ban that closed a deleted report is withheld');
select is(pg_temp.trail_of('moderation.suspend'), 'true true true', 'and so is a decision whose own row is gone');
rollback to savepoint audited;

-- Another admin's read names a report or contest without saying which kind; a read that names none stays listed.
create function pg_temp.reads(p_key text, p_value text) returns integer
language sql volatile as $$
  select count(*)::int from jsonb_array_elements(pg_temp.trail('{"action": "audit.view"}')) as e
  where e #>> array['diff', 'filter', p_key] = p_value
$$;
savepoint other_reads;
update public.reports set status = 'dismissed', closed_at = now(), conversation_id = null;
update public.disputes set status = 'withdrawn', updated_at = now();
insert into private.audit_log (actor_id, actor_kind, action, entity, entity_id, diff)
select p.user_id, 'member', x.action, x.entity, x.entity_id, x.diff
from tests.personas as p, (
  select 'report.create' as action, 'report' as entity, r.id::text as entity_id, '{}'::jsonb as diff
  from public.reports as r
  union all
  select 'dispute.view', 'dispute', d.id::text, '{}' from public.disputes as d
  union all
  select 'audit.view', 'audit_log', 'x', jsonb_build_object('filter', jsonb_build_object('action', 'no-kind', 'entity_id', r.id))
  from public.reports as r
  union all
  select 'audit.view', 'audit_log', 'x',
    jsonb_build_object('filter', jsonb_build_object('action', 'contest', 'entity', 'dispute', 'entity_id', d.id))
  from public.disputes as d
  union all
  select 'audit.view', 'audit_log', 'x', jsonb_build_object('filter', jsonb_build_object('action', 'browse', 'entity', k))
  from unnest(array['report', 'dispute']) as k
) as x
where p.code = 'MOD';
select private.job_retention_reliability(now() + interval '13 months');
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.reads('action', 'no-kind'), 0, 'a read naming a deleted report without its kind is not listed');
select is(pg_temp.reads('action', 'contest'), 0, 'nor a read of a deleted contest');
select is(pg_temp.reads('action', 'browse'), 2, 'a read that names no case stays listed');
rollback to savepoint other_reads;

-- A ban, the role it took and its lift: withheld when the report is gone, and the role when the ban's row is gone too.
savepoint lifted;
update public.moderation_actions set moderator_id = (select user_id from tests.personas where code = 'MOD'),
  starts_at = now(), report_ids = (select array_agg(id) from public.reports)
where id = 'a4000000-0000-4000-8000-000000000002';
insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, lifts_action_id, reason,
  user_message)
select 'a4000000-0000-4000-8000-000000000009', a.target_user_id, a.moderator_id, 'lift', now(), a.id,
  'Fictitious appeal upheld.', 'Your account is open again.'
from public.moderation_actions as a where a.id = 'a4000000-0000-4000-8000-000000000002';
insert into private.audit_log (actor_id, actor_kind, action, entity, entity_id, reason)
select a.moderator_id, 'member', x.action, 'user', a.target_user_id::text, 'A fictitious reason.'
from public.moderation_actions as a, unnest(array['moderation.ban', 'role.revoke', 'moderation.lift']) as x (action)
where a.id = 'a4000000-0000-4000-8000-000000000002';
delete from public.reports;
select is(pg_temp.trail_of('moderation.lift'), 'true true true', 'a lift follows the reports of what it lifted');
select is(pg_temp.trail_of('role.revoke'), 'true true true', 'and so does the role a ban took');
delete from public.moderation_actions where lifts_action_id is not null;
delete from public.moderation_actions where id = 'a4000000-0000-4000-8000-000000000002';
select is(pg_temp.trail_of('role.revoke'), 'true true true', 'also once the ban''s own row is gone');
rollback to savepoint lifted;

-- Which of another admin's searches by id stay listed: one for something that exists, never one for nothing.
create function pg_temp.search(p_action text, p_filter jsonb, p_code text default 'MOD') returns void
language sql volatile as $$
  insert into private.audit_log (actor_id, actor_kind, action, entity, entity_id, diff)
  select user_id, 'member', 'audit.view', 'audit_log', 'x',
    jsonb_build_object('filter', p_filter || jsonb_build_object('action', p_action))
  from tests.personas where code = p_code
$$;
savepoint searches;
select pg_temp.search('by-user', jsonb_build_object('entity_id', (select user_id from tests.personas where code = 'U-DRV')));
select pg_temp.search('by-booking', jsonb_build_object('entity_id', (select id from public.bookings limit 1)));
select pg_temp.search('by-trip', jsonb_build_object('entity_id', (select id from public.trips limit 1)));
insert into private.audit_log (actor_kind, action, entity, entity_id)
values ('system', 'role.grant', 'other', '0f000000-0000-4000-8000-000000000001');
select pg_temp.search('by-trail', '{"entity_id": "0f000000-0000-4000-8000-000000000001"}');
select pg_temp.search('live-report', jsonb_build_object('entity', 'report', 'entity_id', id)) from public.reports limit 1;
select pg_temp.search('live-report-bare', jsonb_build_object('entity_id', id)) from public.reports limit 1;
select pg_temp.search('live-contest', jsonb_build_object('entity', 'dispute', 'entity_id', id)) from public.disputes limit 1;
select pg_temp.search('live-contest-bare', jsonb_build_object('entity_id', id)) from public.disputes limit 1;
select pg_temp.search('gone-report', '{"entity": "report", "entity_id": "0f000000-0000-4000-8000-000000000002"}');
select pg_temp.search('gone-contest', '{"entity": "dispute", "entity_id": "0f000000-0000-4000-8000-000000000003"}');
select pg_temp.search('nothing', '{"entity_id": "0f000000-0000-4000-8000-000000000004"}');
-- A contest nobody opened leaves no trail of its own.
select pg_temp.search('unseen-contest', jsonb_build_object('entity_id', id)) from public.disputes limit 1;
select pg_temp.search('own-nothing', '{"entity_id": "0f000000-0000-4000-8000-000000000004"}', 'ADM');
create function pg_temp.listed() returns text
language sql volatile as $$
  select string_agg(e #>> '{diff,filter,action}', ' ' order by e #>> '{diff,filter,action}')
  from jsonb_array_elements(pg_temp.trail('{"action": "audit.view"}')) as e
  where e #>> '{diff,filter,action}' ~ '^(by|live|gone|nothing|unseen|own)'
$$;
select is(pg_temp.listed(),
  'by-booking by-trail by-trip by-user live-contest live-contest-bare live-report live-report-bare own-nothing unseen-contest',
  'searches for what exists, and the reader''s own, are listed; those for nothing are not');
update public.disputes set status = 'withdrawn', updated_at = now();
update public.reports set status = 'dismissed', closed_at = now(), conversation_id = null;
select private.job_retention_reliability(now() + interval '13 months');
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.listed(), 'by-booking by-trail by-trip by-user own-nothing',
  'and once deleted, a search for the report or contest is gone too, seen or not');
rollback to savepoint searches;

-- 6. The nightly job runs the three steps.
update public.disputes set status = 'withdrawn';
select private.job_privacy_retention(now() + interval '20 months');
select is(pg_temp.n('public.notifications') + pg_temp.n('public.reports') + pg_temp.n('public.disputes'), 0,
  'privacy-retention runs them');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');

select * from finish();
rollback;
