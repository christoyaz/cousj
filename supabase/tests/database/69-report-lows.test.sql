-- B40 FB part 3 (design 06 §9.3, §12): three open lows of the report triage. (1) An admin assigns an escalated report only
-- to an admin (a moderator cannot act on it). (2) Assigning a report to the member who holds it already changes nothing
-- and writes no audit row. (3) A reopening that returns a report to escalated tells the admins again, as an escalation
-- does. Who may execute the RPCs is the generated matrix; the first triage tests are 53-report-triage and 54-report-escalate-reopen.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(47);
set local search_path = "$user", public, extensions;


create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (aal2 for MOD and ADM), keeping its effects: its jsonb result, or {state, message}
-- when it raises.
create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.assign(p_code text, p_report text, p_assignee text default null) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_assign_report(%L, %L)', p_report, p_assignee))
$$;
create function pg_temp.dismiss(p_code text, p_report text, p_reason text default 'No rule was broken here.')
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_dismiss_report(%L, %L)', p_report, p_reason))
$$;
create function pg_temp.escalate(p_code text, p_report text, p_reason text default 'Needs an admin to look at it.')
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_escalate_report(%L, %L)', p_report, p_reason))
$$;
create function pg_temp.reopen(p_code text, p_report text, p_reason text default 'New evidence came in later.')
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_reopen_report(%L, %L)', p_report, p_reason))
$$;

-- A report of its own, as the owner: n names it, the reporter U-REQ and the target U-UNR unless told otherwise.
create function pg_temp.rep(p_n int, p_status text, p_assigned text default null, p_reporter text default 'U-REQ',
  p_target text default 'U-UNR', p_trip uuid default null, p_conv uuid default null) returns text
language plpgsql as $$
declare
  v_id constant text := format('a3900000-0000-4000-8000-0000000002%s', lpad(p_n::text, 2, '0'));
begin
  delete from public.reports where id = v_id::uuid;
  insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, conversation_id, category, source,
    evidence, status, assigned_to, closed_at, closed_by, resolution_reason)
  values (v_id::uuid, pg_temp.uid(p_reporter), 'member', pg_temp.uid(p_target), p_trip, p_conv, 'harassment', 'chat',
    jsonb_build_object('schema', 1), p_status::public.report_status, case when p_assigned is not null then pg_temp.uid(p_assigned) end,
    case when p_status in ('actioned', 'dismissed') then now() - interval '1 day' end,
    case when p_status in ('actioned', 'dismissed') then pg_temp.uid('MOD') end,
    case when p_status in ('actioned', 'dismissed') then 'An earlier decision on this report.' end);
  return v_id;
end;
$$;

create function pg_temp.state(p_report text) returns jsonb
language sql as $$
  select jsonb_build_object('status', r.status, 'assigned_to', r.assigned_to, 'closed_by', r.closed_by,
    'closed', r.closed_at is not null, 'resolution_reason', r.resolution_reason)
  from public.reports as r where r.id = p_report::uuid
$$;

create function pg_temp.audits(p_action text, p_report text) returns bigint
language sql as $$
  select count(*) from private.audit_log as a where a.action = p_action and a.entity = 'report' and a.entity_id = p_report
$$;
create function pg_temp.audit_all(p_report text) returns bigint
language sql as $$
  select count(*) from private.audit_log as a where a.entity = 'report' and a.entity_id = p_report
$$;
create function pg_temp.audit_row(p_action text, p_report text) returns jsonb
language sql as $$
  select jsonb_build_object('actor', a.actor_id, 'diff', a.diff, 'reason', a.reason)
  from private.audit_log as a where a.action = p_action and a.entity = 'report' and a.entity_id = p_report
  order by a.id desc limit 1
$$;
create function pg_temp.notes(p_user text, p_type text) returns bigint
language sql as $$
  select count(*) from public.notifications as n where n.user_id = pg_temp.uid(p_user) and n.type = p_type
$$;

-- The staff of this file: MOD and ADM (the personas), U-PAST a second moderator, U-PIN a second admin. The fixture
-- sessions of the others are aal1, so MFA is switched off.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-PAST'), 'moderator', pg_temp.uid('ADM'), 'a second moderator for the triage tests'),
  (pg_temp.uid('U-PIN'), 'admin', pg_temp.uid('ADM'), 'a second admin for the triage tests'),
  (pg_temp.uid('U-BAN'), 'admin', pg_temp.uid('ADM'), 'a banned admin, for the triage tests');
select set_config('app.staff_mfa_required', 'off', true);

-- ================================================================================================================
-- 1. An escalated report is assigned only to an admin
-- ================================================================================================================
select pg_temp.rep(60, 'escalated', 'MOD');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000260', pg_temp.uid('U-PAST')::text) ->> 'message', 'invalid_input',
  'an admin cannot assign an escalated report to a moderator');
select is((pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000260', pg_temp.uid('U-PAST')::text) ->> 'detail')::jsonb,
  jsonb_build_object('field', 'assignee', 'rule', 'admin'), 'the refusal names the assignee field and the admin rule');
select is(pg_temp.state('a3900000-0000-4000-8000-000000000260'),
  jsonb_build_object('status', 'escalated', 'assigned_to', pg_temp.uid('MOD'), 'closed_by', null, 'closed', false,
    'resolution_reason', null), 'and nothing changes');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000260'), 0::bigint, 'nor is anything audited');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000260', pg_temp.uid('U-PIN')::text) ->> 'status', 'escalated',
  'an admin assigns it to another admin: still escalated');
select is(pg_temp.state('a3900000-0000-4000-8000-000000000260') ->> 'assigned_to', pg_temp.uid('U-PIN')::text, 'the other admin holds it');
select is(pg_temp.audit_row('report.assign', 'a3900000-0000-4000-8000-000000000260') -> 'diff',
  jsonb_build_object('status', jsonb_build_array('escalated', 'escalated'),
    'assigned_to', jsonb_build_array(pg_temp.uid('MOD'), pg_temp.uid('U-PIN'))), 'audited as an assignment');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000260', pg_temp.uid('ADM')::text) ->> 'status', 'escalated', 'an admin takes it for themself');
-- An in_review report still goes to a moderator.
select pg_temp.rep(61, 'in_review', 'MOD');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000261', pg_temp.uid('U-PAST')::text) ->> 'status', 'in_review',
  'an in_review report is still assigned to a moderator');
-- An admin who is a party is refused as the assignee, as before.
select pg_temp.rep(62, 'escalated', 'MOD', 'U-REQ', 'U-PIN');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000262', pg_temp.uid('U-PIN')::text) ->> 'message', 'self_action_forbidden',
  'the admin the report is about is no assignee');

-- ================================================================================================================
-- 2. Assigning a report to the member who already holds it writes nothing
-- ================================================================================================================
select pg_temp.rep(63, 'in_review', 'U-PAST');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000263', pg_temp.uid('U-PAST')::text) - 'updated_at',
  jsonb_build_object('id', 'a3900000-0000-4000-8000-000000000263', 'status', 'in_review', 'escalated', false, 'closed_at', null,
    'assigned_to', jsonb_build_object('user_id', pg_temp.uid('U-PAST'), 'display_name', 'Léa Azar')),
  'an admin assigns an in_review report to its holder: the same answer');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000263'), 0::bigint, 'and no audit row is written');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000263', pg_temp.uid('MOD')::text) ->> 'status', 'in_review', 'another assignee is a change');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000263'), 1::bigint, 'and that is audited');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000263', pg_temp.uid('MOD')::text) ->> 'status', 'in_review', 'the repeat is a no-op');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000263'), 1::bigint, 'with no second audit row');
select pg_temp.rep(64, 'escalated', 'U-PIN');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000264', pg_temp.uid('U-PIN')::text) ->> 'status', 'escalated', 'the same for an escalated report');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000264'), 0::bigint, 'no audit row');
-- The no-op check comes after the checks, never instead of them.
select is(pg_temp.assign('U-PAST', 'a3900000-0000-4000-8000-000000000263', pg_temp.uid('MOD')::text) ->> 'message', 'forbidden',
  'a moderator who is not the assignee is still forbidden');
select is(pg_temp.assign('MOD', 'a3900000-0000-4000-8000-000000000263', pg_temp.uid('MOD')::text) ->> 'message', 'invalid_state',
  'a moderator taking an in_review report is still invalid_state');
select pg_temp.rep(65, 'dismissed', 'MOD');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000265', pg_temp.uid('MOD')::text) ->> 'message', 'invalid_state',
  'a closed report is invalid_state even for its holder');

-- ================================================================================================================
-- 3. A reopening that returns to escalated tells the admins again
-- ================================================================================================================
select pg_temp.rep(66, 'in_review', 'MOD', 'U-REQ', 'U-UNR');
select is(pg_temp.escalate('MOD', 'a3900000-0000-4000-8000-000000000266') ->> 'status', 'escalated', 'an escalated report (set-up)');
select is(pg_temp.notes('ADM', 'staff.report_escalated') + pg_temp.notes('U-PIN', 'staff.report_escalated'), 2::bigint,
  'both admins were told once');
select is(pg_temp.dismiss('ADM', 'a3900000-0000-4000-8000-000000000266') ->> 'status', 'dismissed', 'dismissed by an admin');
select is(pg_temp.reopen('ADM', 'a3900000-0000-4000-8000-000000000266') ->> 'status', 'escalated', 'reopened: escalated again');
select is(pg_temp.notes('U-PIN', 'staff.report_escalated'), 2::bigint, 'the other admin is told again');
select is(pg_temp.notes('ADM', 'staff.report_escalated'), 1::bigint, 'the admin who reopened it is not');
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('U-PIN') and n.type = 'staff.report_escalated'
    order by n.id desc limit 1),
  jsonb_build_object('report_id', 'a3900000-0000-4000-8000-000000000266'), 'with the report id and nothing else');
select is(pg_temp.notes('MOD', 'staff.report_escalated') + pg_temp.notes('U-PAST', 'staff.report_escalated'), 0::bigint,
  'moderators are not told');
select is(pg_temp.audit_row('report.reopen', 'a3900000-0000-4000-8000-000000000266') -> 'diff',
  jsonb_build_object('status', jsonb_build_array('dismissed', 'escalated')), 'the audit row is unchanged');
select is(pg_temp.dismiss('ADM', 'a3900000-0000-4000-8000-000000000266') ->> 'status', 'dismissed', 'dismissed again');
select is(pg_temp.reopen('ADM', 'a3900000-0000-4000-8000-000000000266') ->> 'status', 'escalated', 'and reopened again');
select is(pg_temp.notes('U-PIN', 'staff.report_escalated'), 3::bigint, 'each reopening tells the admins (the audit row keys the notice)');
-- A report that was never escalated tells nobody on reopening.
select pg_temp.rep(67, 'dismissed', 'MOD');
select is(pg_temp.reopen('ADM', 'a3900000-0000-4000-8000-000000000267') ->> 'status', 'in_review', 'a never-escalated report reopens to in_review');
select is(pg_temp.notes('U-PIN', 'staff.report_escalated') + pg_temp.notes('ADM', 'staff.report_escalated'), 4::bigint,
  'and nobody is told');
-- An admin who is a party is not told; the one who reopened is not; a block on the reopening admin never hides it.
select pg_temp.rep(68, 'in_review', 'MOD', 'U-REQ', 'U-PIN');
select is(pg_temp.escalate('MOD', 'a3900000-0000-4000-8000-000000000268') ->> 'status', 'escalated', 'a report about the second admin, escalated');
select is(pg_temp.dismiss('ADM', 'a3900000-0000-4000-8000-000000000268') ->> 'status', 'dismissed', 'dismissed');
select is(pg_temp.reopen('ADM', 'a3900000-0000-4000-8000-000000000268') ->> 'status', 'escalated', 'and reopened by the first admin');
select is(pg_temp.notes('U-PIN', 'staff.report_escalated'), 3::bigint, 'the admin it is about is not told');
select is(pg_temp.notes('ADM', 'staff.report_escalated'), 2::bigint, 'the first admin is told of the escalation, not of their own reopening');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('ADM'));
select pg_temp.rep(69, 'in_review', 'MOD', 'U-REQ', 'U-UNR');
select is(pg_temp.escalate('MOD', 'a3900000-0000-4000-8000-000000000269') ->> 'status', 'escalated', 'a plain report, escalated');
select is(pg_temp.dismiss('ADM', 'a3900000-0000-4000-8000-000000000269') ->> 'status', 'dismissed', 'dismissed by the blocked admin');
select is(pg_temp.reopen('ADM', 'a3900000-0000-4000-8000-000000000269') ->> 'status', 'escalated', 'reopened by the blocked admin');
select is(pg_temp.notes('U-PIN', 'staff.report_escalated'), 5::bigint, 'the admin who blocked them is told, as the system''s notice');
-- A banned admin (the role row stays) is told nothing: admins in good standing only.
select is(pg_temp.notes('U-BAN', 'staff.report_escalated'), 0::bigint, 'a banned admin was told nothing');
-- The request claims are put back after the notices: auth.uid() read in the same statement, right after a reopening that
-- told admins, is still the caller.
select pg_temp.rep(70, 'in_review', 'MOD', 'U-REQ', 'U-UNR');
select pg_temp.escalate('MOD', 'a3900000-0000-4000-8000-000000000270');
select pg_temp.dismiss('ADM', 'a3900000-0000-4000-8000-000000000270');
select is(pg_temp.run_as('ADM', format('select public.admin_reopen_report(%L, %L) || jsonb_build_object(%L, auth.uid())',
    'a3900000-0000-4000-8000-000000000270', 'New evidence came in later.', 'uid')) ->> 'uid', pg_temp.uid('ADM')::text,
  'the caller is still the caller right after the notices went out');
select is(pg_temp.reopen('U-PAST', 'a3900000-0000-4000-8000-000000000269') ->> 'message', 'forbidden', 'a moderator still cannot reopen');

select * from finish();
rollback;
