-- B40 part 1b, the two report reads (design 06 §9.3, §10; 03 §3.17; 08 §6.7, §13.3; 02 §6.7.2): public.admin_list_reports
-- (the queue: filtered, ordered escalated first then oldest first, a keyset cursor, a capped limit) and
-- public.admin_get_report (one report with its frozen evidence snapshot, the target's history, and one report.view
-- audit row per call). Who may execute them is the generated matrix (supabase/tests/rpc/admin_list_reports,
-- admin_get_report); this file proves the behaviour. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(70);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (aal2 for MOD and ADM): its result as jsonb, or {state, message} when it raises.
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
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The queue as a moderator: the ids of the rows, in order.
create function pg_temp.queue(p_filter text default '{}', p_cursor text default null, p_limit int default 25,
  p_code text default 'MOD') returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_list_reports(%L::jsonb, %L, %s)', p_filter, p_cursor,
    coalesce(p_limit::text, 'null')))
$$;

create function pg_temp.ids(p_result jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(r ->> 'id' order by o), '{}') from jsonb_array_elements(p_result -> 'rows') with ordinality as t (r, o)
$$;

create function pg_temp.views(p_report text) returns bigint
language sql as $$
  select count(*) from private.audit_log as a where a.action = 'report.view' and a.entity_id = p_report
$$;

-- More reports as the owner, past the fixture RP1 (U-ACC on U-DRV, in_review, taken by MOD, now):
-- R2 escalated (U-REQ on U-DRV, 2 days old), R3 open (U-ACC on U-SUS, 3 days old), R4 dismissed (5 days old).
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, note, evidence, status,
  created_at, closed_at, closed_by, resolution_reason)
select v.id::uuid, rp.user_id, 'member', tg.user_id, v.category::public.report_category, v.source::public.report_source,
  v.note, jsonb_build_object('schema', 1, 'captured_at', now(), 'messages', '[]'::jsonb), v.status::public.report_status,
  now() - v.age::interval, case when v.status = 'dismissed' then now() - interval '4 days' end,
  case when v.status = 'dismissed' then (select user_id from tests.personas where code = 'MOD') end,
  case when v.status = 'dismissed' then 'No rule was broken.' end
from (values
  ('a3900000-0000-4000-8000-000000000002', 'U-REQ', 'U-DRV', 'harassment', 'chat', 'He kept messaging me.', 'escalated', '2 days'),
  ('a3900000-0000-4000-8000-000000000003', 'U-ACC', 'U-SUS', 'spam', 'profile', 'A spam link on the profile.', 'open', '3 days'),
  ('a3900000-0000-4000-8000-000000000004', 'U-UNR', 'U-BLK', 'other', 'trip', 'Not a real trip.', 'dismissed', '5 days')
) as v (id, reporter, target, category, source, note, status, age)
join tests.personas as rp on rp.code = v.reporter
join tests.personas as tg on tg.code = v.target;

-- 1. The queue, as a moderator (06 §9.3): the default filter is the three open states, escalated first, then oldest first
select is(pg_temp.ids(pg_temp.queue()),
  array['a3900000-0000-4000-8000-000000000002', 'a3900000-0000-4000-8000-000000000003',
        'a3900000-0000-4000-8000-000000000001'],
  'the default queue is R2 (escalated), R3 (3 days), RP1 (now); the dismissed R4 is left out');
select is(pg_temp.queue() -> 'next_cursor', 'null'::jsonb, 'a short queue has no next cursor');
select is(pg_temp.ids(pg_temp.queue('{"status": ["dismissed"]}')), array['a3900000-0000-4000-8000-000000000004'],
  'the status filter reaches the dismissed report');
select is(pg_temp.ids(pg_temp.queue('{"status": ["open", "in_review", "escalated", "actioned", "dismissed"]}')),
  array['a3900000-0000-4000-8000-000000000002', 'a3900000-0000-4000-8000-000000000004',
        'a3900000-0000-4000-8000-000000000003', 'a3900000-0000-4000-8000-000000000001'],
  'every status: escalated first, then oldest first (R4 is 5 days old)');
select is(pg_temp.ids(pg_temp.queue('{"escalated": "yes"}')), array['a3900000-0000-4000-8000-000000000002'],
  'escalated = yes keeps the escalated report');
select is(pg_temp.ids(pg_temp.queue('{"escalated": "no"}')),
  array['a3900000-0000-4000-8000-000000000003', 'a3900000-0000-4000-8000-000000000001'], 'escalated = no leaves it out');
select is(pg_temp.ids(pg_temp.queue('{"category": "spam"}')), array['a3900000-0000-4000-8000-000000000003'],
  'the category filter');
select is(pg_temp.ids(pg_temp.queue('{"source": "chat"}')),
  array['a3900000-0000-4000-8000-000000000002', 'a3900000-0000-4000-8000-000000000001'], 'the source filter');
select is(pg_temp.ids(pg_temp.queue('{"assigned": "me"}')), array['a3900000-0000-4000-8000-000000000001'],
  'assigned = me, as MOD: RP1');
select is(pg_temp.ids(pg_temp.queue('{"assigned": "me"}', null, 25, 'ADM')), '{}'::text[], 'assigned = me, as ADM: none');
select is(pg_temp.ids(pg_temp.queue('{"assigned": "unassigned"}')),
  array['a3900000-0000-4000-8000-000000000002', 'a3900000-0000-4000-8000-000000000003'], 'assigned = unassigned');
select is(pg_temp.ids(pg_temp.queue(null)), pg_temp.ids(pg_temp.queue()), 'a null filter is the default filter');

-- 2. Paging: a keyset cursor, stable and in the same order
select is(pg_temp.ids(pg_temp.queue('{}', null, 2)),
  array['a3900000-0000-4000-8000-000000000002', 'a3900000-0000-4000-8000-000000000003'], 'limit 2: the first two');
select isnt(pg_temp.queue('{}', null, 2) -> 'next_cursor', 'null'::jsonb, 'and a cursor for the rest');
select is(pg_temp.ids(pg_temp.queue('{}', pg_temp.queue('{}', null, 2) ->> 'next_cursor', 2)),
  array['a3900000-0000-4000-8000-000000000001'], 'the cursor continues with the last report');
select is(pg_temp.queue('{}', pg_temp.queue('{}', null, 2) ->> 'next_cursor', 2) -> 'next_cursor', 'null'::jsonb,
  'and the last page has no cursor');
-- Exactly the limit left (mutation run 17 Dec, item 22): three rows, limit three: all rows, and no cursor to an empty page.
select is(pg_temp.queue('{}', null, 3) -> 'next_cursor', 'null'::jsonb, 'exactly limit rows left: no next cursor');
select is(jsonb_array_length(pg_temp.queue('{}', null, 3) -> 'rows'), 3, 'and all three rows are returned');
-- A page of one, by the cursor.
select is(pg_temp.ids(pg_temp.queue('{}', pg_temp.queue('{}', null, 1) ->> 'next_cursor', 1)),
  array['a3900000-0000-4000-8000-000000000003'], 'the second page of one is R3');

-- 3. The limit: a default, a floor, a cap
insert into public.reports (reporter_id, target_kind, target_user_id, category, source, evidence)
select pg_temp.uid('U-ACC'), 'member', pg_temp.uid('U-PAST'), 'other', 'profile', jsonb_build_object('schema', 1)
from generate_series(1, 105);
select is(jsonb_array_length(pg_temp.queue('{}', null, 500) -> 'rows'), 100, 'a limit above 100 is capped at 100');
select is(jsonb_array_length(pg_temp.queue('{}', null, null) -> 'rows'), 25, 'a null limit is the default of 25');
select is(pg_temp.queue('{}', null, 0) ->> 'message', 'invalid_input', 'a limit below one is invalid_input');
select is(pg_temp.queue('{}', null, 0) ->> 'state', 'PT400', 'invalid_input is PT400');
delete from public.reports where target_user_id = pg_temp.uid('U-PAST');

-- 4. Bad input is refused, never ignored
select is(pg_temp.queue('{"nope": 1}') ->> 'message', 'invalid_input', 'an unknown filter key is refused');
select is(pg_temp.queue('{"status": ["open", "bogus"]}') ->> 'message', 'invalid_input', 'an unknown status is refused');
select is(pg_temp.queue('{"escalated": "maybe"}') ->> 'message', 'invalid_input', 'a bad escalated value is refused');
select is(pg_temp.queue('{"category": "bogus"}') ->> 'message', 'invalid_input', 'an unknown category is refused');
select is(pg_temp.queue('[]') ->> 'message', 'invalid_input', 'a filter that is not an object is refused');
select is(pg_temp.queue('{}', 'not-a-cursor') ->> 'message', 'invalid_input', 'a bad cursor is refused');

-- 5. What a row carries: the chips and counts, never the note, the evidence, an e-mail or a message body
select is(
  (select r from jsonb_array_elements(pg_temp.queue() -> 'rows') as t (r) where r ->> 'id' = 'a3900000-0000-4000-8000-000000000001')
  - 'created_at',
  jsonb_build_object('id', 'a3900000-0000-4000-8000-000000000001', 'target_kind', 'member',
    'category', 'asked_for_cash_or_fare', 'source', 'chat', 'status', 'in_review', 'escalated', false,
    'target', jsonb_build_object('user_id', pg_temp.uid('U-DRV'), 'display_name', 'Karim Haddad'),
    'reporter', jsonb_build_object('user_id', pg_temp.uid('U-ACC'), 'display_name', 'Maya Khoury'),
    'assigned_to', jsonb_build_object('user_id', pg_temp.uid('MOD'), 'display_name', 'Lina Fares'),
    'open_on_target', 2, 'automatic', false),
  'a row is the id, the labels, the target, the reporter, the assignee and the open reports on the same target');
select is(position('@' in pg_temp.queue()::text), 0, 'no e-mail address in the queue');
select is(position('driver asked me' in pg_temp.queue()::text), 0, 'and neither the note nor the evidence');

-- 6. admin_get_report: the report, its snapshot, the target's history, one audit row per call
select is(pg_temp.views('a3900000-0000-4000-8000-000000000001'), 0::bigint, 'nothing is audited before a view');
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001')$$)
  - 'created_at' - 'updated_at' - 'target_history' - 'related' - 'evidence',
  jsonb_build_object('id', 'a3900000-0000-4000-8000-000000000001', 'target_kind', 'member',
    'category', 'asked_for_cash_or_fare', 'source', 'chat', 'status', 'in_review', 'escalated', false,
    'note', 'The driver asked me for cash.', 'resolution_reason', null, 'closed_at', null, 'has_conversation', true,
    'trip_id', 'a2800000-0000-4000-8000-000000000001', 'automatic', false,
    'target', jsonb_build_object('user_id', pg_temp.uid('U-DRV'), 'display_name', 'Karim Haddad'),
    'reporter', jsonb_build_object('user_id', pg_temp.uid('U-ACC'), 'display_name', 'Maya Khoury'),
    'assigned_to', jsonb_build_object('user_id', pg_temp.uid('MOD'), 'display_name', 'Lina Fares')),
  'the report DTO: its fields, the people, whether a conversation is attached (never its id)');
select is(pg_temp.views('a3900000-0000-4000-8000-000000000001'), 1::bigint, 'one report.view row after one view');
select is(pg_temp.run_as('ADM', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001') -> 'evidence' -> 'schema'$$),
  '1'::jsonb, 'an admin reads the evidence snapshot too (schema v1)');
select is(pg_temp.views('a3900000-0000-4000-8000-000000000001'), 2::bigint, 'every view is audited, not once per moderator');
select is(
  (select a.actor_id || ':' || a.entity || ':' || a.diff::text from private.audit_log as a
   where a.action = 'report.view' and a.actor_id = pg_temp.uid('MOD')),
  pg_temp.uid('MOD') || ':report:{}', 'the audit row names the moderator and the report, and carries no data');
select is(
  pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-0000000000ff')$$) ->> 'message',
  'not_found', 'an unknown report is not_found');
select is(pg_temp.views('a3900000-0000-4000-8000-0000000000ff'), 0::bigint, 'and is not audited');
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001')$$) -> 'evidence' -> 'target' ->> 'display_name',
  'Karim Haddad', 'the evidence is the snapshot as filed');

-- Moderators never read live messages (PT-MOD, 08 §13.3): a message sent after the report is nowhere in the DTO.
insert into public.messages (conversation_id, sender_id, kind, body)
values ('a3500000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), 'text', 'A message sent after the report was filed.');
select is(position('after the report' in pg_temp.run_as('MOD',
  $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001')$$)::text), 0,
  'a live message is not in the report (the conversation is a separate RPC, part 2)');
select is(position('@' in pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001')$$)::text), 0,
  'no e-mail address in the report');

-- 7. The target's history and the related reports
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001') -> 'related'$$)
  -> 0 ->> 'id', 'a3900000-0000-4000-8000-000000000002', 'the other open report on the same target (R2) is related');
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000003') -> 'target_history'$$),
  jsonb_build_object('account_status', 'suspended', 'reports_received_12m', 1, 'blocking_cancellations', 0,
    'sanctions', jsonb_build_array(jsonb_build_object('action', 'suspend', 'suspend_days', 7,
      'starts_at', (select starts_at from public.moderation_actions where id = 'a4000000-0000-4000-8000-000000000001'),
      'ends_at', (select ends_at from public.moderation_actions where id = 'a4000000-0000-4000-8000-000000000001'),
      'lifted', false))),
  'a suspended target: the account status, the reports received, the sanction (never its reason or its moderator)');

-- 8. A party to a report never reads it (06 R-11, §5.3): not as the target, not as the reporter. The queue leaves such a
-- report out and the detail says not_found (so it does not say the report exists), and writes no audit row.
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence)
values ('a3900000-0000-4000-8000-0000000000e1', pg_temp.uid('U-REQ'), 'member', pg_temp.uid('MOD'), 'discrimination', 'chat',
          jsonb_build_object('schema', 1)),
       ('a3900000-0000-4000-8000-0000000000e2', pg_temp.uid('MOD'), 'member', pg_temp.uid('U-DRV'), 'fake_identity', 'profile',
          jsonb_build_object('schema', 1));
select is(pg_temp.ids(pg_temp.queue('{"category": "discrimination"}')), '{}'::text[],
  'a moderator who is the target does not see the report in the queue');
select is(pg_temp.ids(pg_temp.queue('{"category": "fake_identity"}')), '{}'::text[],
  'nor one they filed themselves');
select is(pg_temp.ids(pg_temp.queue('{"category": "discrimination"}', null, 25, 'ADM')),
  array['a3900000-0000-4000-8000-0000000000e1'], 'an admin who is no party sees it');
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-0000000000e1')$$) ->> 'message',
  'not_found', 'the detail of a report about the moderator is not_found');
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-0000000000e2')$$) ->> 'message',
  'not_found', 'and of a report the moderator filed');
select is(pg_temp.views('a3900000-0000-4000-8000-0000000000e1') + pg_temp.views('a3900000-0000-4000-8000-0000000000e2'),
  0::bigint, 'and no audit row is written for either');
select is(pg_temp.run_as('ADM', $$select public.admin_get_report('a3900000-0000-4000-8000-0000000000e1') -> 'id'$$),
  '"a3900000-0000-4000-8000-0000000000e1"'::jsonb, 'an admin who is no party reads it');
-- The helper: the reporter, the target, the trip's driver and a passenger of the trip are parties.
select is(private.is_report_party(pg_temp.uid('U-DRV'), null, null, 'a2800000-0000-4000-8000-000000000001'), true,
  'the trip''s driver is a party');
select is(private.is_report_party(pg_temp.uid('U-ACC'), null, null, 'a2800000-0000-4000-8000-000000000001'), true,
  'a passenger of the trip is a party');
select is(private.is_report_party(pg_temp.uid('U-UNR'), pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'), 'a2800000-0000-4000-8000-000000000001'),
  false, 'a member who is none of them is not');
select is(private.is_report_party(null, pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'), null), false, 'a null caller is no party');

-- 9. Target history: what a member's blocks cost others (06 §9.3, 03 DL-9), counted from the staff-only audit rows
select private.audit(pg_temp.uid('U-DRV'), 'block.system_cancel', 'booking', 'a3300000-0000-4000-8000-000000000001',
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001', 'booking_id', 'a3300000-0000-4000-8000-000000000001'));
select private.audit(pg_temp.uid('U-DRV'), 'block.system_cancel', 'booking', 'a3300000-0000-4000-8000-000000000002',
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000002', 'booking_id', 'a3300000-0000-4000-8000-000000000002'));
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001') -> 'target_history' -> 'blocking_cancellations'$$),
  '2'::jsonb, 'the system cancellations the target caused by blocking are counted');
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000003') -> 'target_history' -> 'blocking_cancellations'$$),
  '0'::jsonb, 'and a target who blocked nobody has none');

-- 10. A party's own report is nowhere else either: not in `related`, not in the counts (round 2). e1 is U-REQ's report on
-- MOD (MOD is its target); RP1's target U-DRV has e2, which MOD filed (MOD is its reporter). For MOD's view of R2 (U-REQ on
-- U-DRV), e2 must not appear in `related` and must not be counted; for ADM, who is no party, it is and must be.
select is(pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000002') -> 'related'$$)::text
  like '%0000000000e2%', false, 'a report the moderator filed is not in related');
select is(pg_temp.run_as('ADM', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000002') -> 'related'$$)::text
  like '%0000000000e2%', true, 'but an admin who is no party sees it there');
select is(
  (select r ->> 'open_on_target' from jsonb_array_elements(pg_temp.queue('{}', null, 100) -> 'rows') as t (r)
   where r ->> 'id' = 'a3900000-0000-4000-8000-000000000002')::int + 1,
  (select r ->> 'open_on_target' from jsonb_array_elements(pg_temp.queue('{}', null, 100, 'ADM') -> 'rows') as t (r)
   where r ->> 'id' = 'a3900000-0000-4000-8000-000000000002')::int,
  'open_on_target does not count the report the moderator filed (one fewer than the admin sees)');

select is(
  (pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000002') -> 'target_history' -> 'reports_received_12m'$$))::int + 1,
  (pg_temp.run_as('ADM', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000002') -> 'target_history' -> 'reports_received_12m'$$))::int,
  'reports_received_12m does not count the report the moderator filed either');

-- 10. The student's decision, Thu 17 Dec 2026: ANY moderator may read a report's evidence, and every read is
-- audited. RP1 is assigned to MOD; U-UNR is no party to it, is made a moderator here, and was never assigned.
create function pg_temp.views_by(p_actor text) returns bigint
language sql as $$
  select count(*) from private.audit_log as a
  where a.action = 'report.view' and a.actor_id = pg_temp.uid(p_actor)
$$;
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-UNR'), 'moderator', pg_temp.uid('ADM'), 'a second moderator, not the assigned one');
select set_config('app.staff_mfa_required', 'off', true); -- the fixture's aal1 session stands in for MFA
select is(
  pg_temp.run_as('U-UNR', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001') -> 'id'$$),
  to_jsonb('a3900000-0000-4000-8000-000000000001'::text),
  'a moderator who is not the assigned one reads the report');
select is(pg_temp.views_by('U-UNR'), 1::bigint, 'and that read is audited under their own id');
select is(
  pg_temp.run_as('U-UNR', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001') -> 'evidence' -> 'schema'$$),
  '1'::jsonb, 'they read the evidence snapshot');
select is(pg_temp.views_by('U-UNR'), 2::bigint, 'a second read writes a second audit row: every read is audited');
select set_config('app.staff_mfa_required', 'on', true);
select is(
  pg_temp.run_as('U-BLK', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001')$$) ->> 'message',
  'forbidden', 'a member who is not a moderator is refused');
select is(pg_temp.views_by('U-BLK'), 0::bigint, 'and nothing is audited for the refused call');
select is(
  pg_temp.run_as('U-UNR', $$select public.admin_get_report('a3900000-0000-4000-8000-000000000001')$$, true) ->> 'message',
  'mfa_required', 'a moderator without MFA is refused (the setting is back on)');

-- 11. The evidence as filed (06 §9.3, console review L3): the detail returns the stored snapshot exactly, its frozen messages
-- included, and no key added. A report whose snapshot holds two messages, so dropping them or adding a key changes it.
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status)
values ('a3900000-0000-4000-8000-0000000000f1', pg_temp.uid('U-ACC'), 'member', pg_temp.uid('U-DRV'), 'other', 'chat',
  jsonb_build_object('schema', 1, 'captured_at', now(), 'trip', null, 'request_note', null, 'photo_path', null,
    'rating', null, 'target', jsonb_build_object('user_id', pg_temp.uid('U-DRV'), 'display_name', 'Karim Haddad', 'faculty', null),
    'messages', jsonb_build_array(jsonb_build_object('id', 1, 'body', 'A frozen message one.'),
                                  jsonb_build_object('id', 2, 'body', 'A frozen message two.'))),
  'open');
select is(
  pg_temp.run_as('MOD', $$select public.admin_get_report('a3900000-0000-4000-8000-0000000000f1') -> 'evidence'$$),
  (select evidence from public.reports where id = 'a3900000-0000-4000-8000-0000000000f1'),
  'the evidence the detail returns is the stored snapshot exactly: its two frozen messages, and no key added');

select * from finish();
rollback;
