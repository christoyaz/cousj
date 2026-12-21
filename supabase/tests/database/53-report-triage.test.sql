-- B40 part 2, report triage, first half (design 06 §9.3, §5.3; 03 §3.17; 02 §6.7.2): public.admin_assign_report (take,
-- assign, release) and admin_dismiss_report. Who may execute them is the generated matrix
-- (supabase/tests/rpc/admin_assign_report, admin_dismiss_report); this file proves what they do: the states they move
-- between, the reason dismiss requires, the one audit row each writes, who is told, and the people they refuse (a
-- self-action, a party). Escalate and reopen come in the next part, with their own tests.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(73);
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
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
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
-- sessions of the others are aal1, so MFA is switched off, and the aal1 checks switch it on again.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-PAST'), 'moderator', pg_temp.uid('ADM'), 'a second moderator for the triage tests'),
  (pg_temp.uid('U-PIN'), 'admin', pg_temp.uid('ADM'), 'a second admin for the triage tests');
-- A suspended and a banned member who still hold a staff role (a sanction does not delete the role row): they hold no power.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-SUS'), 'moderator', pg_temp.uid('ADM'), 'a suspended moderator, for the triage tests'),
  (pg_temp.uid('U-BAN'), 'admin', pg_temp.uid('ADM'), 'a banned admin, for the triage tests');
select set_config('app.staff_mfa_required', 'off', true);

-- ================================================================================================================
-- 1. admin_assign_report: take, assign, release (06 §9.3; no reason needed, one audit row)
-- ================================================================================================================
select pg_temp.rep(1, 'open');
select is(pg_temp.assign('MOD', 'a3900000-0000-4000-8000-000000000201', pg_temp.uid('MOD')::text) - 'updated_at',
  jsonb_build_object('id', 'a3900000-0000-4000-8000-000000000201', 'status', 'in_review', 'escalated', false,
    'closed_at', null, 'assigned_to', jsonb_build_object('user_id', pg_temp.uid('MOD'), 'display_name', 'Lina Fares')),
  'a moderator takes an open report: it is in_review and theirs');
select is(pg_temp.audit_row('report.assign', 'a3900000-0000-4000-8000-000000000201'),
  jsonb_build_object('actor', pg_temp.uid('MOD'),
    'diff', jsonb_build_object('status', jsonb_build_array('open', 'in_review'),
      'assigned_to', jsonb_build_array(null, pg_temp.uid('MOD'))), 'reason', null),
  'one report.assign audit row: the actor, the status and the assignee before and after, no reason (a workflow step)');
select is(pg_temp.assign('U-PAST', 'a3900000-0000-4000-8000-000000000201', pg_temp.uid('U-PAST')::text) ->> 'message',
  'invalid_state', 'another moderator cannot take a report that is already taken');
select is(pg_temp.assign('MOD', 'a3900000-0000-4000-8000-000000000201', pg_temp.uid('MOD')::text) ->> 'message',
  'invalid_state', 'nor can the assignee take it again');
select is(pg_temp.assign('U-PAST', 'a3900000-0000-4000-8000-000000000201') ->> 'message', 'forbidden',
  'another moderator cannot release it either');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000201'), 1::bigint, 'the refused calls write no audit row');

-- Release: the assignee, or an admin; back to open, no assignee.
select is(pg_temp.assign('MOD', 'a3900000-0000-4000-8000-000000000201') ->> 'status', 'open',
  'the assignee releases the report: it is open again');
select is(pg_temp.state('a3900000-0000-4000-8000-000000000201') - 'resolution_reason',
  jsonb_build_object('status', 'open', 'assigned_to', null, 'closed_by', null, 'closed', false), 'with no assignee');
select is(pg_temp.audit_row('report.assign', 'a3900000-0000-4000-8000-000000000201') -> 'diff',
  jsonb_build_object('status', jsonb_build_array('in_review', 'open'),
    'assigned_to', jsonb_build_array(pg_temp.uid('MOD'), null)), 'the release is audited the same way');
select is(pg_temp.assign('MOD', 'a3900000-0000-4000-8000-000000000201') ->> 'message', 'invalid_state',
  'releasing an open report is invalid_state');
select pg_temp.rep(2, 'in_review', 'MOD');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000202') ->> 'status', 'open',
  'an admin releases a report taken by a moderator');
select pg_temp.rep(3, 'escalated', 'MOD');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000203') ->> 'message', 'invalid_state',
  'an escalated report is not released (it stays with the admins)');

-- Assign to another: admin only; the assignee is an active staff member who is no party.
select pg_temp.rep(4, 'open');
select is(pg_temp.assign('MOD', 'a3900000-0000-4000-8000-000000000204', pg_temp.uid('U-PAST')::text) ->> 'message',
  'forbidden', 'a moderator cannot assign a report to someone else');
select is(pg_temp.state('a3900000-0000-4000-8000-000000000204') ->> 'status', 'open', 'it stays open');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000204', pg_temp.uid('U-PAST')::text) ->> 'status',
  'in_review', 'an admin assigns an open report to a moderator: in_review');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000204', pg_temp.uid('MOD')::text) ->> 'status',
  'in_review', 'an admin moves a report from one moderator to another: still in_review');
select is(pg_temp.audit_row('report.assign', 'a3900000-0000-4000-8000-000000000204') -> 'diff',
  jsonb_build_object('status', jsonb_build_array('in_review', 'in_review'),
    'assigned_to', jsonb_build_array(pg_temp.uid('U-PAST'), pg_temp.uid('MOD'))), 'and that is audited');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000203', pg_temp.uid('U-PIN')::text) ->> 'status',
  'escalated', 'an admin assigns an escalated report without leaving the state');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000204', pg_temp.uid('ADM')::text) ->> 'status',
  'in_review', 'an admin takes a report for themself, whoever has it');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000204', pg_temp.uid('U-REQ')::text) ->> 'message',
  'invalid_input', 'a member who is no staff cannot be the assignee');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000204', pg_temp.uid('U-SUS')::text) ->> 'message',
  'invalid_input', 'nor a suspended member');
select pg_temp.rep(5, 'open', null, 'U-PAST', 'U-UNR');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000205', pg_temp.uid('U-PAST')::text) ->> 'message',
  'involved_party', 'the assignee who filed the report is a party: refused');
select pg_temp.rep(6, 'open', null, 'U-REQ', 'U-PAST');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000206', pg_temp.uid('U-PAST')::text) ->> 'message',
  'self_action_forbidden', 'the assignee the report is about is refused: it is their own account');
select is(pg_temp.assign('ADM', 'a3900000-0000-4000-8000-000000000206', pg_temp.uid('U-REQ')::text) ->> 'message',
  'invalid_input', 'and a non-staff assignee is invalid_input even then');
select is(pg_temp.assign('MOD', pg_temp.rep(7, 'dismissed'), pg_temp.uid('MOD')::text) ->> 'message', 'invalid_state', 'a closed report is not taken');
select is(pg_temp.assign('MOD', 'a3900000-0000-4000-8000-0000000002ff', pg_temp.uid('MOD')::text) ->> 'message',
  'not_found', 'an unknown report is not_found');
select is(pg_temp.assign('U-REQ', 'a3900000-0000-4000-8000-000000000204', pg_temp.uid('U-REQ')::text) ->> 'message',
  'forbidden', 'a member with no staff role is forbidden');

-- ================================================================================================================
-- 2. admin_dismiss_report (06 §5.2, §9.3; 03 §3.17): a reason, closed, the reporter told, one audit row
-- ================================================================================================================
select pg_temp.rep(10, 'in_review', 'MOD', 'U-REQ', 'U-UNR', null, 'a3500000-0000-4000-8000-000000000001');
create temp table hold_before as select legal_hold from public.conversations where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-000000000210', 'short') ->> 'message', 'reason_required',
  'a reason under 10 characters is refused');
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-0000000002ff', 'short') ->> 'message', 'reason_required',
  'the reason comes before the lookup, so a bad reason says nothing about a report');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000210'), 0::bigint, 'the refused calls write no audit row');
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-000000000210', '  No rule was broken here.  ') - 'updated_at' - 'closed_at',
  jsonb_build_object('id', 'a3900000-0000-4000-8000-000000000210', 'status', 'dismissed', 'escalated', false,
    'assigned_to', jsonb_build_object('user_id', pg_temp.uid('MOD'), 'display_name', 'Lina Fares')),
  'a moderator dismisses an in_review report');
select is(pg_temp.state('a3900000-0000-4000-8000-000000000210'),
  jsonb_build_object('status', 'dismissed', 'assigned_to', pg_temp.uid('MOD'), 'closed_by', pg_temp.uid('MOD'),
    'closed', true, 'resolution_reason', 'No rule was broken here.'),
  'closed by them, with the reason trimmed, still assigned to the moderator who took it');
select is(pg_temp.audit_row('report.dismiss', 'a3900000-0000-4000-8000-000000000210'),
  jsonb_build_object('actor', pg_temp.uid('MOD'), 'diff', jsonb_build_object('status', jsonb_build_array('in_review', 'dismissed')),
    'reason', 'No rule was broken here.'), 'one report.dismiss audit row, the reason in its own column');
select is(pg_temp.notes('U-REQ', 'report.closed'), 1::bigint, 'the reporter is told the report was reviewed (in-app)');
select is((select n.ctx from public.notifications as n where n.user_id = pg_temp.uid('U-REQ') and n.type = 'report.closed'),
  jsonb_build_object('report_id', 'a3900000-0000-4000-8000-000000000210'), 'with the report id and nothing else: never the reason or the outcome');
select is(pg_temp.notes('U-UNR', 'report.closed'), 0::bigint, 'the reported member is told nothing');
select is((select legal_hold from public.conversations where id = 'a3500000-0000-4000-8000-000000000001'),
  (select legal_hold from hold_before), 'the conversation''s legal hold is not touched (the retention job keeps it, 02 §6.5.1)');
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-000000000210') ->> 'message', 'invalid_state',
  'a dismissed report is not dismissed again');
select is(pg_temp.notes('U-REQ', 'report.closed'), 1::bigint, 'and the reporter is not told twice');
-- The hold: dismissing a report never lets go of the conversation while a contest on its booking is open (the flag
-- does not say who set it, #406), and a report's own hold stays until retention (02 §6.5.1).
update public.conversations set legal_hold = true where id = 'a3500000-0000-4000-8000-000000000001';
select is((select count(*) from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001' and status = 'open'),
  1::bigint, 'set-up: a contest on the conversation''s booking is open');
select pg_temp.rep(15, 'in_review', 'MOD', 'U-REQ', 'U-UNR', null, 'a3500000-0000-4000-8000-000000000001');
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-000000000215') ->> 'status', 'dismissed',
  'a report on that conversation is dismissed');
select is((select legal_hold from public.conversations where id = 'a3500000-0000-4000-8000-000000000001'), true,
  'the conversation stays held while the contest is open');
select is((select count(*) from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001' and status = 'open'),
  1::bigint, 'and the contest is untouched');
-- Block-proof: a reporter who blocked the moderator still learns the outcome.
select pg_temp.rep(11, 'in_review', 'MOD', 'U-BLK', 'U-UNR');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-BLK'), pg_temp.uid('MOD'));
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-000000000211') ->> 'status', 'dismissed',
  'a report whose reporter blocked the moderator is dismissed');
select is(pg_temp.notes('U-BLK', 'report.closed'), 1::bigint, 'and that reporter is still told');
-- States.
select pg_temp.rep(12, 'open');
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-000000000212') ->> 'message', 'invalid_state',
  'an open report is taken before it is dismissed');
select pg_temp.rep(13, 'actioned');
select is(pg_temp.dismiss('ADM', 'a3900000-0000-4000-8000-000000000213') ->> 'message', 'invalid_state',
  'an actioned report is not dismissed');
select pg_temp.rep(14, 'escalated', 'MOD');
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-000000000214') ->> 'message', 'forbidden',
  'a moderator cannot dismiss an escalated report');
select is(pg_temp.state('a3900000-0000-4000-8000-000000000214') ->> 'status', 'escalated', 'it stays escalated');
select is(pg_temp.dismiss('ADM', 'a3900000-0000-4000-8000-000000000214') ->> 'status', 'dismissed',
  'an admin does');
select is(pg_temp.audit_row('report.dismiss', 'a3900000-0000-4000-8000-000000000214') -> 'diff',
  jsonb_build_object('status', jsonb_build_array('escalated', 'dismissed')), 'from escalated, audited as such');
select is(pg_temp.dismiss('MOD', 'a3900000-0000-4000-8000-0000000002ff') ->> 'message', 'not_found', 'an unknown report is not_found');

-- ================================================================================================================
-- 3. Parties and self-actions are refused (06 §5.3): the target is a self-action, the reporter, the trip's driver and a
-- passenger of the trip are involved parties. Nothing changes, nothing is audited or sent.
-- ================================================================================================================
-- U-DRV (driver of T1) and U-ACC (passenger on T1) are made moderators; MOD files and is the target of reports.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-DRV'), 'moderator', pg_temp.uid('ADM'), 'a moderator who drives, for the party tests'),
  (pg_temp.uid('U-ACC'), 'moderator', pg_temp.uid('ADM'), 'a moderator who rides, for the party tests');
-- Four calls by one actor on reports of every state: take (open), release and dismiss (in_review), dismiss (escalated).
create function pg_temp.party_checks(p_actor text, p_n int, p_reporter text, p_target text, p_trip uuid) returns void
language plpgsql as $$
declare
  v_open text;
  v_review text;
  v_esc text;
  v_before bigint;
  v_notes bigint;
begin
  v_open := pg_temp.rep(p_n, 'open', null, p_reporter, p_target, p_trip);
  v_review := pg_temp.rep(p_n + 1, 'in_review', 'MOD', p_reporter, p_target, p_trip);
  v_esc := pg_temp.rep(p_n + 2, 'escalated', 'MOD', p_reporter, p_target, p_trip);
  select count(*) into v_before from private.audit_log as a where a.entity = 'report' and a.entity_id in (v_open, v_review, v_esc);
  select count(*) into v_notes from public.notifications as n where n.type in ('report.closed', 'staff.report_escalated');
  perform set_config('cousj.party_results', jsonb_build_array(
    pg_temp.assign(p_actor, v_open, pg_temp.uid(p_actor)::text) ->> 'message',
    pg_temp.assign(p_actor, v_review) ->> 'message',
    pg_temp.dismiss(p_actor, v_review) ->> 'message',
    pg_temp.dismiss(p_actor, v_esc) ->> 'message')::text, true);
  perform set_config('cousj.party_unchanged', (v_before = (select count(*) from private.audit_log as a
      where a.entity = 'report' and a.entity_id in (v_open, v_review, v_esc))
    and v_notes = (select count(*) from public.notifications as n where n.type in ('report.closed', 'staff.report_escalated'))
    and pg_temp.state(v_open) ->> 'status' = 'open' and pg_temp.state(v_review) ->> 'status' = 'in_review'
    and pg_temp.state(v_esc) ->> 'status' = 'escalated')::text, true);
end;
$$;
select pg_temp.party_checks('MOD', 40, 'U-REQ', 'MOD', null);
select is(current_setting('cousj.party_results')::jsonb,
  to_jsonb(array['self_action_forbidden', 'self_action_forbidden', 'self_action_forbidden', 'self_action_forbidden']),
  'the moderator the report is about: take, release, dismiss and dismiss-escalated all say self_action_forbidden');
select is(current_setting('cousj.party_unchanged')::boolean, true, 'and nothing changed, nothing was audited or sent');
select pg_temp.party_checks('MOD', 50, 'MOD', 'U-UNR', null);
select is(current_setting('cousj.party_results')::jsonb,
  to_jsonb(array['involved_party', 'involved_party', 'involved_party', 'involved_party']),
  'a moderator who filed the report: involved_party everywhere');
select is(current_setting('cousj.party_unchanged')::boolean, true, 'nothing changed');
select pg_temp.party_checks('U-DRV', 60, 'U-REQ', 'U-UNR', 'a2800000-0000-4000-8000-000000000001');
select is(current_setting('cousj.party_results')::jsonb,
  to_jsonb(array['involved_party', 'involved_party', 'involved_party', 'involved_party']),
  'a moderator who drives the trip of the report is an involved party');
select is(current_setting('cousj.party_unchanged')::boolean, true, 'nothing changed');
select pg_temp.party_checks('U-ACC', 70, 'U-REQ', 'U-UNR', 'a2800000-0000-4000-8000-000000000001');
select is(current_setting('cousj.party_results')::jsonb,
  to_jsonb(array['involved_party', 'involved_party', 'involved_party', 'involved_party']),
  'and so is one who rides it');
select is(current_setting('cousj.party_unchanged')::boolean, true, 'nothing changed');
-- An admin who is a party is refused too (an admin dismisses an escalated report, so the check cannot be the role's).
select is(pg_temp.dismiss('ADM', pg_temp.rep(45, 'escalated', null, 'U-REQ', 'ADM')) ->> 'message', 'self_action_forbidden',
  'an admin cannot dismiss an escalated report about themself');
select is(pg_temp.dismiss('ADM', pg_temp.rep(46, 'escalated', null, 'ADM', 'U-UNR')) ->> 'message', 'involved_party',
  'nor one they filed');
select is(pg_temp.dismiss('U-PIN', pg_temp.rep(47, 'escalated', null, 'U-PIN', 'U-UNR')) ->> 'message', 'involved_party',
  'nor can the second admin dismiss one they filed');
select is(pg_temp.audit_all('a3900000-0000-4000-8000-000000000245') + pg_temp.audit_all('a3900000-0000-4000-8000-000000000246')
  + pg_temp.audit_all('a3900000-0000-4000-8000-000000000247'), 0::bigint, 'and none is audited');
-- A refusal for a party-to-be on an unknown report is not_found, as for anyone.
select is(pg_temp.dismiss('U-DRV', 'a3900000-0000-4000-8000-0000000002fe') ->> 'message', 'not_found',
  'an unknown report is not_found for a party-to-be, too');

-- ================================================================================================================
-- 4. Staff only, with MFA; a report is never changed by anyone else
-- ================================================================================================================
select pg_temp.rep(90, 'in_review', 'MOD');
select set_config('app.staff_mfa_required', 'on', true);
select is(pg_temp.run_as('MOD', $$select public.admin_dismiss_report('a3900000-0000-4000-8000-000000000290', 'No rule was broken here.')$$, true)
  ->> 'message', 'mfa_required', 'a moderator without MFA is refused');
select is(pg_temp.run_as('ADM', $$select public.admin_assign_report('a3900000-0000-4000-8000-000000000290', null)$$, true)
  ->> 'message', 'mfa_required', 'so is an admin');
select is(pg_temp.dismiss('U-SUS', 'a3900000-0000-4000-8000-000000000290') ->> 'message', 'forbidden',
  'a suspended moderator holds no staff power');
select is(pg_temp.assign('U-SUS', 'a3900000-0000-4000-8000-000000000290', pg_temp.uid('U-SUS')::text) ->> 'message', 'forbidden',
  'or takes a report');
select is(pg_temp.dismiss('U-BAN', 'a3900000-0000-4000-8000-000000000290') ->> 'message', 'forbidden', 'a banned admin cannot dismiss');
select is(pg_temp.run_as('anon', $$select public.admin_assign_report('a3900000-0000-4000-8000-000000000290', null)$$) ->> 'state',
  '42501', 'anon cannot call it');
select is(pg_temp.state('a3900000-0000-4000-8000-000000000290') ->> 'status', 'in_review', 'the report is as it was');
-- The audit catalogue carries all four report triage actions (the second half re-uses them) and keeps the older ones.
select is((select array(select k from jsonb_object_keys(private.audit_catalogue()) as t (k)
  where k in ('report.assign', 'report.dismiss', 'report.escalate', 'report.reopen', 'report.view', 'dispute.resolve',
    'user.view') order by k)),
  array['dispute.resolve', 'report.assign', 'report.dismiss', 'report.escalate', 'report.reopen', 'report.view', 'user.view'],
  'the catalogue has the four report actions and keeps the older ones');

select * from finish();
rollback;
