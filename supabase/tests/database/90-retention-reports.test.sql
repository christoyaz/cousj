-- B43 part 7e, the reports and sanctions step (design 02 §10.1; 08 §20.7; T-RET-01): closed reports with their
-- evidence go 12 months after closing, sanctions 12 months after they end; a ban that stands stays, and what an open
-- report or contest still needs stays. Once a report is gone nobody can tell who was a party to it, so the staff
-- pages (06 R-11) close what they can no longer check. On the fixtures' rows. Fictitious people only.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(51);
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

-- 1. Closed reports, 12 months after closing.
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

-- 2. Sanctions, 12 months after they end. MA1 is U-SUS's 7-day suspension, MA2 U-BAN's standing ban.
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

-- A report naming only the trip waits for that trip's contest.
update public.reports set status = 'dismissed', closed_at = now(), booking_id = null, conversation_id = null,
  trip_id = (select trip_id from public.disputes limit 1);
update public.disputes set status = 'open';
select private.job_retention_moderation(now() + interval '20 months');
select ok(pg_temp.n('public.reports') > 0, 'a report on a contested trip is kept');
rollback to savepoint other_sanctions;

-- A sanction that outlives its report (06 R-11): with the report gone nobody can tell who was a party to it.
create function pg_temp.ban_view(p_code text) returns text
language plpgsql volatile as $$
declare
  v jsonb;
  v_target constant uuid := (select a.target_user_id from public.moderation_actions as a
    where a.id = 'a4000000-0000-4000-8000-000000000002');
begin
  perform tests.authenticate_as(p_code);
  v := public.admin_get_user(v_target);
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return (v #>> '{sanctions,0,actor}' is null)::text || ' ' || (v #>> '{sanctions,0,reason}' is null)::text;
end;
$$;
create function pg_temp.ban_code(p_code text) returns text
language plpgsql volatile as $$
declare
  v jsonb;
  v_target constant uuid := (select a.target_user_id from public.moderation_actions as a
    where a.id = 'a4000000-0000-4000-8000-000000000002');
begin
  perform tests.authenticate_as(p_code);
  v := public.admin_get_user(v_target);
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v #>> '{sanctions,0,reason_code}';
end;
$$;
update public.moderation_actions set reason_code = 'other' where id = 'a4000000-0000-4000-8000-000000000002';
savepoint outlived;
update public.moderation_actions set report_ids = (select array_agg(id) from public.reports)
where id = 'a4000000-0000-4000-8000-000000000002';
update public.reports set status = 'dismissed', closed_at = now(), conversation_id = null;
update public.disputes set status = 'withdrawn';
select is(pg_temp.ban_view('MOD'), 'false false', 'staff who are not a party read the actor and reason');
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.n('public.reports'), 0, 'the closed report goes and the ban stands');
select is(pg_temp.ban_view('MOD'), 'true true', 'and its actor and reason are then withheld from other staff');
select is((select pg_temp.ban_code('MOD')), null, 'and so is its category');
select is(pg_temp.ban_view('ADM'), 'false false', 'whoever gave the ban still reads their own decision');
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
select ok(pg_temp.trail_of('report.') is not null, 'and the case rows');
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.trail_of('report.'), null, 'rows naming a deleted report are not listed');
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
  select 'audit.view', 'audit_log', 'x', jsonb_build_object('filter', jsonb_build_object('action', 'no-kind', 'entity_id', r.id))
  from public.reports as r
  union all
  select 'audit.view', 'audit_log', 'x', jsonb_build_object('filter', jsonb_build_object('action', 'browse', 'entity', k))
  from unnest(array['report']) as k
) as x
where p.code = 'MOD';
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.reads('action', 'no-kind'), 0, 'a read naming a deleted report without its kind is not listed');
select is(pg_temp.reads('action', 'browse'), 1, 'a read that names no case stays listed');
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
select private.job_retention_moderation(now() + interval '13 months');
select is(pg_temp.listed(), 'by-booking by-trail by-trip by-user live-contest live-contest-bare own-nothing unseen-contest',
  'and once deleted, a search for the report is gone too; searches for contests, which stay, stay listed');
rollback to savepoint searches;

-- A decision closed two reports, and the moderator is a party to one of them. The other waits (a held chat) while
-- that one goes: the moderator must not then learn the decision's author or reasons (06 R-11).
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.entity(p_code text) returns integer
language plpgsql volatile as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  v := public.admin_entity_audit('report', 'a3900000-0000-4000-8000-000000000001');
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return (select count(*) from jsonb_array_elements(v) as e where e ->> 'action' like 'moderation.%');
end;
$$;
create function pg_temp.resolution(p_code text) returns text
language plpgsql volatile as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  v := public.admin_get_report('a3900000-0000-4000-8000-000000000001');
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v ->> 'resolution_reason';
end;
$$;
-- ADM closed the fixture report and the moderator's own with one decision, p_at.
create function pg_temp.decide(p_action public.moderation_action_kind, p_at timestamptz) returns void
language plpgsql volatile as $$
declare
  v_first constant uuid := 'a3900000-0000-4000-8000-000000000001';
  v_mine constant uuid := 'a3900000-0000-4000-8000-000000000009';
  v_target uuid;
begin
  select r.target_user_id into v_target from public.reports as r where r.id = v_first;
  insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status)
  values (v_mine, pg_temp.uid('MOD'), 'member', v_target, 'asked_for_cash_or_fare', 'chat', '{"schema": 1}', 'open');
  update public.disputes set status = 'withdrawn';
  update public.conversations set legal_hold = true where id = 'a3500000-0000-4000-8000-000000000001';
  update public.reports set status = 'actioned', closed_at = p_at, closed_by = pg_temp.uid('ADM'),
    resolution_reason = 'A fictitious reason.',
    conversation_id = case when id = v_first then 'a3500000-0000-4000-8000-000000000001'::uuid end
  where id in (v_first, v_mine);
  insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, report_ids, reason,
    user_message, created_at)
  values ('a4000000-0000-4000-8000-000000000007', v_target, pg_temp.uid('ADM'), p_action, p_at,
    array[v_first, v_mine], 'A fictitious reason.', 'A fictitious message.', p_at);
  insert into private.audit_log (at, actor_id, actor_kind, action, entity, entity_id, reason)
  values (p_at, pg_temp.uid('ADM'), 'admin', 'moderation.' || p_action::text, 'user', v_target::text,
    'A fictitious reason.');
end;
$$;

savepoint siblings;
select pg_temp.decide('ban', now() - interval '13 months');
select is(pg_temp.entity('MOD'), 0, 'a party to one of the reports is not told the decision on the other');
select is(pg_temp.resolution('MOD'), null, 'nor its resolution reason');
select private.job_retention_moderation(now());
select is((select count(*) from public.reports where id::text like 'a3900000-%'), 1::bigint,
  'their report goes, the held one waits');
select is(pg_temp.entity('MOD'), 0, 'and still not the decision, now that nobody can tell');
select is(pg_temp.resolution('MOD'), null, 'nor the resolution reason');
select is(pg_temp.entity('ADM'), 1, 'its author still reads their own decision');
select is(pg_temp.resolution('ADM'), 'A fictitious reason.', 'and their own reason');
rollback to savepoint siblings;
-- A warning's own row goes at the same 12 months, so nothing is left to say which reports it closed.
select pg_temp.decide('warn', now() - interval '13 months');
select private.job_retention_moderation(now());
select is((select count(*) from public.moderation_actions where id = 'a4000000-0000-4000-8000-000000000007'),
  0::bigint, 'the warning is gone');
select is(pg_temp.resolution('MOD'), null, 'and the reason stays withheld without it');
rollback to savepoint siblings;
-- Within the 12 months nothing changes: a moderator who is a party to neither reads it.
select pg_temp.decide('warn', now() - interval '11 months');
update public.reports set reporter_id = null where id = 'a3900000-0000-4000-8000-000000000009';
select is(pg_temp.resolution('MOD'), 'A fictitious reason.', 'a younger report shows its reason as before');
rollback to savepoint siblings;

-- A report is gone 12 months after closing, so the involved-party window cannot be longer than that.
select is((select s.value_schema ->> 'maximum' from public.app_settings as s
  where s.key = 'moderation.involved_report_days'), '365', 'the report window is at most 365 days');
select ok(not private.value_matches('366', (select s.value_schema from public.app_settings as s
  where s.key = 'moderation.involved_report_days')), 'and 366 is refused');

-- 3. The nightly job runs the step.
update public.disputes set status = 'withdrawn';
update public.reports set status = 'dismissed', closed_at = now();
select private.job_privacy_retention(now() + interval '13 months');
select is(pg_temp.n('public.reports'), 0, 'privacy-retention runs it');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');

select * from finish();
rollback;
