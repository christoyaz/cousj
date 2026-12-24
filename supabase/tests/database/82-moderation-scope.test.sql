-- B40 (06 §9.3; 03 §3.17): a message report filed without the reporter's yes shares the reported message only, not the
-- thread. And a report's audit trail leaves out a decision that also closed a report its reader is a party to (06 R-11).
-- Fictitious personas; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(5 + 3 + 1 + 9);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- One statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message}.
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
  reset role; -- the session's own role again: it may switch triggers off for the arrangements
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.msg(p_dto jsonb) returns text language sql as $$ select p_dto ->> 'message' $$;

-- 1. The thread of a message report.
\set c1 'a3500000-0000-4000-8000-000000000001'
insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', pg_temp.uid('U-ACC'), 'text', 'b40s an earlier private line');
insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', pg_temp.uid('U-DRV'), 'text', 'b40s the reported line') returning id as bad \gset
insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', pg_temp.uid('U-DRV'), 'text', 'b40s a later private line') returning id as later \gset

create function pg_temp.file(p_message bigint, p_yes boolean, p_category text) returns text
language sql as $$
  select pg_temp.run_as('U-ACC', format(
    'select public.create_report(''message'', %L, %L, ''chat'', null, %L)', p_message::text, p_category, p_yes)) ->> 'report_id'
$$;
create function pg_temp.view_(p_report text) returns jsonb
language sql as $$
  select pg_temp.run_as('MOD', format('select public.admin_get_report_conversation(%L, %L)', p_report,
    'Checking the reported exchange.'))
$$;
create function pg_temp.remove(p_report text, p_message bigint) returns jsonb
language sql as $$
  select pg_temp.run_as('MOD', format('select public.admin_remove_message(%L, %s, %L)', p_report, p_message,
    'This message breaks the rules.'))
$$;
create function pg_temp.detail(p_report text) returns jsonb
language sql as $$ select pg_temp.run_as('MOD', format('select public.admin_get_report(%L)', p_report)) $$;
create function pg_temp.take(p_report text) returns jsonb
language sql as $$ select pg_temp.run_as('MOD', format('select public.admin_assign_report(%L, %L)', p_report, pg_temp.uid('MOD'))) $$;

select pg_temp.file(:bad, false, 'harassment') as alone \gset
select pg_temp.take(:'alone') \g /dev/null
select is(pg_temp.detail(:'alone') ->> 'has_conversation', 'false', 'without the yes: no conversation is offered');
select is(pg_temp.msg(pg_temp.view_(:'alone')), 'conversation_not_attached', 'without the yes: the thread is not read');
select is(pg_temp.msg(pg_temp.remove(:'alone', :later)), 'not_found', 'without the yes: no other message is reached');
select is((select m.hidden_at from public.messages as m where m.id = :later), null, 'the other message stays');
select is(pg_temp.remove(:'alone', :bad) ->> 'message_id', :'bad', 'the reported message itself can be removed');

insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', pg_temp.uid('U-DRV'), 'text', 'b40s a second reported line') returning id as bad2 \gset
select pg_temp.file(:bad2, true, 'spam') as shared \gset
select pg_temp.take(:'shared') \g /dev/null
select is(pg_temp.detail(:'shared') ->> 'has_conversation', 'true', 'with the yes: the conversation is offered');
select ok((select count(*) from jsonb_array_elements(pg_temp.view_(:'shared') -> 'messages') as m
  where (m ->> 'id')::bigint = :later) = 1, 'with the yes: the thread is read');
select is(pg_temp.remove(:'shared', :later) ->> 'message_id', :'later', 'with the yes: another message can be removed');

-- A yes in a thread with no other message is not told apart from a no (no column holds the yes): the staff get less.
delete from public.messages where conversation_id = :'c1';
insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', pg_temp.uid('U-DRV'), 'text', 'b40s the only line') returning id as only \gset
select pg_temp.file(:only, true, 'discrimination') as single \gset
select pg_temp.take(:'single') \g /dev/null
select is(pg_temp.msg(pg_temp.view_(:'single')), 'conversation_not_attached', 'a one-message yes reads as a no');

-- 2. The audit trail of a report whose decision also closed a report the reader filed.
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-SUS'), 'moderator', pg_temp.uid('ADM'), 'b40s fixture');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-SUS');
create function pg_temp.rep(p_id text, p_reporter text) returns void
language sql as $$
  insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status)
  values (p_id::uuid, pg_temp.uid(p_reporter), 'member', pg_temp.uid('U-BLK'), 'spam', 'chat',
    jsonb_build_object('schema', 1), 'in_review')
$$;
select pg_temp.rep('a3900000-0000-4000-8000-0000000004a1', 'U-ACC') \g /dev/null
select pg_temp.rep('a3900000-0000-4000-8000-0000000004b1', 'MOD') \g /dev/null
create temp table sanction as select pg_temp.run_as('ADM', format(
  'select public.admin_apply_sanction(%L, ''suspend_7d'', %L, null, %L, null, ''other'')', pg_temp.uid('U-BLK'),
  'Both reports describe the same conduct.',
  array['a3900000-0000-4000-8000-0000000004a1', 'a3900000-0000-4000-8000-0000000004b1']::uuid[])) as v;
select pg_temp.run_as('ADM', format('select public.admin_lift_sanction(%L, %L)', (select v ->> 'action_id' from sanction),
  'Lifted after the appeal was read.')) \g /dev/null
create function pg_temp.trail(p_code text) returns text[]
language sql as $$
  select array(select x ->> 'action' from jsonb_array_elements(pg_temp.run_as(p_code,
    'select public.admin_entity_audit(''report'', ''a3900000-0000-4000-8000-0000000004a1'')')) as x
    where x ->> 'action' like 'moderation.%' order by 1)
$$;
create function pg_temp.said(p_code text) returns text
language sql as $$
  select pg_temp.run_as(p_code, 'select public.admin_get_report(''a3900000-0000-4000-8000-0000000004a1'')')
    ->> 'resolution_reason'
$$;
select is((select v ->> 'action' from sanction), 'suspend_7d', 'one decision closes both reports');
select is(pg_temp.said('MOD'), null, 'nor its reason, on the other''s detail');
select is(pg_temp.trail('MOD'), '{}'::text[], 'a party to one of them is not told who decided, on the other''s trail');
set local app.staff_mfa_required = 'off'; -- only MOD and ADM sign in with a second factor here
select is(pg_temp.trail('U-SUS'), '{moderation.lift,moderation.suspend}'::text[], 'another moderator reads both rows');
select is(pg_temp.trail('ADM'), '{moderation.lift,moderation.suspend}'::text[], 'the admin who decided reads them');
select is(pg_temp.said('U-SUS'), 'Both reports describe the same conduct.', 'another moderator reads the reason');
-- The one who decided, made a party to the other report afterwards, keeps what they wrote.
update public.reports set reporter_id = pg_temp.uid('ADM') where id = 'a3900000-0000-4000-8000-0000000004b1';
select is(pg_temp.trail('ADM'), '{moderation.lift,moderation.suspend}'::text[], 'their own decision stays on the trail');
select is(pg_temp.said('ADM'), 'Both reports describe the same conduct.', 'and its reason on the detail');
-- A report closed by itself hides nothing from a moderator who is a party to another one.
select pg_temp.rep('a3900000-0000-4000-8000-0000000004c1', 'U-ACC') \g /dev/null
select pg_temp.run_as('ADM', 'select public.admin_dismiss_report(''a3900000-0000-4000-8000-0000000004c1'', ''Nothing against the rules here.'')') \g /dev/null
select is(pg_temp.run_as('MOD', 'select public.admin_get_report(''a3900000-0000-4000-8000-0000000004c1'')')
  ->> 'resolution_reason', 'Nothing against the rules here.', 'a dismissal of one report is read as before');

select * from finish();
rollback;
