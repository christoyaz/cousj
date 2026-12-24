-- B20 (design 06 §8.2 AuditTrail, §9.3, §10; 08 §13.4): admin_entity_audit('report', id), the Audit trail block of the console's
-- report page. The 20 newest audit rows of one report: its own rows (report.create, assign, escalate, dismiss, reopen; never the
-- report.view rows of a page visit) and the sanctions that closed it (moderation.warn, suspend or ban, and the lift of one).
-- Who may execute it is the generated matrix (supabase/tests/rpc/). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(60);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (aal2 unless told), keeping its effects: its jsonb result, or {state, message, detail} when it raises.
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
    v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', case when v_detail ~ '^[{]' then v_detail::jsonb end);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.trail(p_code text, p_report text, p_entity text default 'report') returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_entity_audit(%L, %L::uuid)', p_entity, p_report))
$$;
create function pg_temp.actions(p_code text, p_report text) returns text[]
language sql as $$
  select coalesce(array_agg(e ->> 'action' order by o), '{}') from jsonb_array_elements(pg_temp.trail(p_code, p_report)) with ordinality as t (e, o)
$$;

-- A report of its own, as the owner: n names it, the reporter U-REQ and the target U-UNR unless told otherwise.
create function pg_temp.rep(p_n int, p_status text, p_assigned text default null, p_reporter text default 'U-REQ',
  p_target text default 'U-UNR') returns text
language plpgsql as $$
declare
  v_id constant text := format('a2000000-0000-4000-8000-0000000003%s', lpad(p_n::text, 2, '0'));
begin
  insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status, assigned_to)
  values (v_id::uuid, pg_temp.uid(p_reporter), 'member', pg_temp.uid(p_target), 'harassment', 'chat',
    jsonb_build_object('schema', 1), p_status::public.report_status, case when p_assigned is not null then pg_temp.uid(p_assigned) end);
  return v_id;
end;
$$;
create function pg_temp.apply(p_code text, p_user text, p_action text, p_reason text, p_report text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_apply_sanction(%L::uuid, %L, %L, null, array[%L]::uuid[], p_reason_code => %L)',
    pg_temp.uid(p_user), p_action, p_reason, p_report,
    case when p_action <> 'warn' then 'other' end))
$$;

-- 1. A report nobody has acted on: an empty trail.
select pg_temp.rep(1, 'open');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000301'), '[]'::jsonb, 'a report with no audit row has an empty trail');

-- 2. Its own rows, newest first; the filing member is the actor of report.create.
select lives_ok($$select private.audit(pg_temp.uid('U-REQ'), 'report.create', 'report', 'a2000000-0000-4000-8000-000000000301',
  jsonb_build_object('target_kind', 'member'))$$, 'the filing is audited');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['report.create'], 'the trail shows the filing');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000301') -> 0 -> 'actor',
  jsonb_build_object('user_id', pg_temp.uid('U-REQ'), 'display_name', 'Jad Tannous'), 'the actor is named (staff read it)');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000301') -> 0) as k),
  array['action', 'actor', 'at', 'diff', 'reason'], 'a row is {action, actor, at, diff, reason}: no hash, id, request id or entity');

-- 3. A visit writes report.view; the trail leaves it out, and reading the trail writes nothing.
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a2000000-0000-4000-8000-000000000301')$$) ->> 'id',
  'a2000000-0000-4000-8000-000000000301', 'a moderator opens the report');
select is((select count(*) from private.audit_log as a where a.action = 'report.view' and a.entity_id = 'a2000000-0000-4000-8000-000000000301'),
  1::bigint, 'the visit is audited');
create temp table before_read as select count(*) as n from private.audit_log;
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['report.create'], 'but report.view is not in the trail');
select is((select count(*) from private.audit_log), (select n from before_read), 'reading the trail writes no audit row');

-- 4. Take, then warn with the report named: the warn is in the trail, with its reason and counts.
select is(pg_temp.run_as('MOD', format('select public.admin_assign_report(%L::uuid, %L::uuid)',
  'a2000000-0000-4000-8000-000000000301', pg_temp.uid('MOD'))) ->> 'status', 'in_review', 'the moderator takes it');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['report.assign', 'report.create'], 'the take is in the trail, newest first');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', 'Asked a rider for cash on the trip.', 'a2000000-0000-4000-8000-000000000301') ->> 'reports_actioned',
  '1', 'the warn closes the report');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['moderation.warn', 'report.assign', 'report.create'],
  'the warn is in the report''s trail');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000301') -> 0 ->> 'reason', 'Asked a rider for cash on the trip.',
  'with its reason');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000301') -> 0 -> 'diff' -> 'reports', '1'::jsonb, 'and its diff');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000301') -> 0 #>> '{actor,display_name}', 'Lina Fares', 'by the moderator');

-- 5. Another report on the same member, sanctioned for another reason: its warn is not in the first report's trail.
select pg_temp.rep(2, 'in_review', 'MOD');
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', 'Rude to a rider in the chat.', 'a2000000-0000-4000-8000-000000000302') ->> 'reports_actioned',
  '1', 'a second report on the same member is warned');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000302'), array['moderation.warn'], 'the second report shows its own warn only');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000302') -> 0 ->> 'reason', 'Rude to a rider in the chat.', 'with its own reason');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['moderation.warn', 'report.assign', 'report.create'],
  'and the first report''s trail did not change');

-- 5b. The same reason alone is not enough: another moderator, another member or another time is another decision.
select pg_temp.rep(10, 'in_review', 'ADM');
select is(pg_temp.apply('ADM', 'U-UNR', 'warn', 'Asked a rider for cash on the trip.', 'a2000000-0000-4000-8000-000000000310') ->> 'reports_actioned',
  '1', 'an admin warns the same member with the same reason');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000310'), array['moderation.warn'], 'the admin''s report has its warn');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000310') -> 0 #>> '{actor,display_name}', 'Joseph Chahine', 'by the admin');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['moderation.warn', 'report.assign', 'report.create'],
  'another moderator''s warn with the same reason is not in the first report''s trail');
select pg_temp.rep(11, 'in_review', 'MOD', 'U-REQ', 'U-BLK');
select is(pg_temp.apply('MOD', 'U-BLK', 'warn', 'Asked a rider for cash on the trip.', 'a2000000-0000-4000-8000-000000000311') ->> 'reports_actioned',
  '1', 'the same moderator warns another member with the same reason');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['moderation.warn', 'report.assign', 'report.create'],
  'that warn is not in the first report''s trail either');
select is((select count(*) from private.audit_log as a where a.action = 'moderation.warn' and a.entity_id = pg_temp.uid('U-UNR')::text), 3::bigint,
  'U-UNR has three warns before the older one');
select lives_ok(format($$insert into private.audit_log (at, actor_id, actor_kind, action, entity, entity_id, diff, reason, prev_hash, row_hash)
  select now() - interval '1 minute', %L::uuid, a.actor_kind, 'moderation.warn', 'user', %L, '{"suggested": "warn", "reports": 1}'::jsonb,
    'Asked a rider for cash on the trip.', '\x00', '\x00'
  from private.audit_log as a where a.action = 'moderation.warn' limit 1$$, pg_temp.uid('MOD'), pg_temp.uid('U-UNR')::text),
  'an older warn of the same member by the same moderator with the same reason is written');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000301'), array['moderation.warn', 'report.assign', 'report.create'],
  'it is not in the first report''s trail: the time tells the decisions apart');
select is((select count(*) from private.audit_log as a where a.action = 'moderation.warn' and a.entity_id = pg_temp.uid('U-UNR')::text), 4::bigint,
  'and the older warn really was written');

-- 5c. A sanction stays in the trail after the member it was about deletes their account (the report loses its target).
select pg_temp.rep(12, 'in_review', 'MOD', 'U-REQ', 'U-CXL');
select is(pg_temp.apply('MOD', 'U-CXL', 'warn', 'Shared a rider''s plans in the chat.', 'a2000000-0000-4000-8000-000000000312') ->> 'reports_actioned',
  '1', 'a member is warned on the twelfth report');
update public.reports set target_user_id = null where id = 'a2000000-0000-4000-8000-000000000312';
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000312'), array['moderation.warn'],
  'the warn stays in the trail when the report has lost its target (the member deleted their account)');

-- 6. A suspension and its lift are in the trail of the report that closed it.
select pg_temp.rep(3, 'in_review', 'MOD', 'U-REQ', 'U-PAST');
select is(pg_temp.apply('MOD', 'U-PAST', 'suspend_7d', 'Unsafe driving, again.', 'a2000000-0000-4000-8000-000000000303') ->> 'reports_actioned',
  '1', 'a suspension closes the third report');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000303'), array['moderation.suspend'], 'the suspension is in its trail');
select is(pg_temp.run_as('MOD', format('select public.admin_lift_sanction(%L::uuid, ''The appeal was upheld.'')',
  (select m.id from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-PAST') and m.action = 'suspend'))) ->> 'status',
  'active', 'the suspension is lifted');
select is(pg_temp.actions('MOD', 'a2000000-0000-4000-8000-000000000303'), array['moderation.lift', 'moderation.suspend'], 'the lift follows it');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000303') -> 0 ->> 'reason', 'The appeal was upheld.', 'with the lift''s reason');

-- 7. A dismissal, an escalation and a reopening are the report's own rows.
select pg_temp.rep(4, 'in_review', 'MOD');
select is(pg_temp.run_as('MOD', $$select public.admin_escalate_report('a2000000-0000-4000-8000-000000000304', 'Needs an admin to look at it.')$$) ->> 'status',
  'escalated', 'a report is escalated');
select is(pg_temp.run_as('ADM', $$select public.admin_dismiss_report('a2000000-0000-4000-8000-000000000304', 'No rule was broken here.')$$) ->> 'status',
  'dismissed', 'and an admin dismisses it');
select is(pg_temp.actions('ADM', 'a2000000-0000-4000-8000-000000000304'), array['report.dismiss', 'report.escalate'], 'both are in the trail');
select is(pg_temp.trail('ADM', 'a2000000-0000-4000-8000-000000000304') -> 0 ->> 'reason', 'No rule was broken here.', 'the dismissal shows its reason');
select is(pg_temp.trail('ADM', 'a2000000-0000-4000-8000-000000000304') -> 1 -> 'diff' -> 'status', '["in_review", "escalated"]'::jsonb, 'and the escalation its status change');

-- 8. The 20 newest, newest first; a row written by the system has no actor; an actor with no profile has no name.
select pg_temp.rep(5, 'open');
select lives_ok($$
  select private.audit(case when g = 1 then null when g = 2 then 'a2999999-0000-4000-8000-000000000999'::uuid else pg_temp.uid('MOD') end,
    'report.assign', 'report', 'a2000000-0000-4000-8000-000000000305',
    jsonb_build_object('status', 'in_review', 'assigned_to', g::text))
  from generate_series(1, 25) as g$$, '25 rows of one report are written');
select is(jsonb_array_length(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000305')), 20, 'the trail holds 20 rows');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000305') -> 0 -> 'diff' ->> 'assigned_to', '25', 'newest first');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000305') -> 19 -> 'diff' ->> 'assigned_to', '6', 'and the oldest five are dropped');
select lives_ok($$select private.audit(null, 'report.assign', 'report', 'a2000000-0000-4000-8000-000000000306', jsonb_build_object('assigned_to', 'x'))$$,
  'a system row on a report that does not exist is written');
select pg_temp.rep(6, 'open');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000306') -> 0 -> 'actor', 'null'::jsonb, 'a system row has no actor');
select pg_temp.rep(7, 'open');
select lives_ok($$select private.audit('a2999999-0000-4000-8000-000000000999'::uuid, 'report.assign', 'report', 'a2000000-0000-4000-8000-000000000307',
  jsonb_build_object('assigned_to', 'x'))$$, 'a row by an actor with no profile is written');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000307') -> 0 -> 'actor',
  '{"user_id": null, "display_name": null}'::jsonb, 'it names neither an id nor a name when the actor has no profile');

-- 9. Who may read it, and what is refused.
select is(pg_temp.trail('ADM', 'a2000000-0000-4000-8000-000000000301') -> 0 ->> 'action', 'moderation.warn', 'an admin reads it too');
select is(pg_temp.trail('U-UNR', 'a2000000-0000-4000-8000-000000000301') ->> 'message', 'forbidden', 'a member reads no trail');
select is(pg_temp.run_as('MOD', $$select public.admin_entity_audit('report', 'a2000000-0000-4000-8000-000000000301')$$, true) ->> 'message',
  'mfa_required', 'aal1 is refused');
select is(pg_temp.run_as('anon', $$select public.admin_entity_audit('report', 'a2000000-0000-4000-8000-000000000301')$$) ->> 'state', '42501',
  'anon cannot execute it');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000999') ->> 'message', 'not_found', 'an unknown report is not_found');
select is(pg_temp.run_as('MOD', $$select public.admin_entity_audit('report', null)$$) ->> 'message', 'not_found', 'so is a null id');
select pg_temp.rep(8, 'in_review', 'ADM', 'MOD', 'U-UNR');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000308') ->> 'message', 'not_found', 'the reporter reads no trail of their own report');
select pg_temp.rep(9, 'in_review', 'ADM', 'U-REQ', 'MOD');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000309') ->> 'message', 'not_found', 'nor does the target');
select is(pg_temp.trail('MOD', 'a2000000-0000-4000-8000-000000000301', 'user') ->> 'message', 'invalid_input', 'an entity other than report is refused for now');
select is(pg_temp.run_as('MOD', $$select public.admin_entity_audit(null, 'a2000000-0000-4000-8000-000000000301')$$) ->> 'message', 'invalid_input', 'so is no entity');

select * from finish();
rollback;
