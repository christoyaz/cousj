-- B40 (06 §9.3, §6.5): a moderator reads the conversation attached to a report and removes one of its messages. Who
-- may execute the two RPCs is the generated matrix; this file proves what they do. Fictitious people only; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(40);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- One statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message}.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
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
create function pg_temp.view_(p_code text, p_report text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_get_report_conversation(%L, %L)', p_report,
    'Checking the reported exchange.'))
$$;
create function pg_temp.remove(p_code text, p_report text, p_message bigint, p_key uuid default null) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_remove_message(%L, %s, %L, %L)', p_report, p_message,
    'This message breaks the rules.', p_key))
$$;

-- A report about p_target filed by p_reporter; n names it.
create function pg_temp.rep(p_n int, p_status text, p_conv uuid, p_reporter text default 'U-ACC',
  p_target text default 'U-DRV') returns text
language plpgsql as $$
declare
  v_id constant text := format('a3900000-0000-4000-8000-0000000004%s', lpad(p_n::text, 2, '0'));
begin
  insert into public.reports (id, reporter_id, target_kind, target_user_id, conversation_id, category, source, evidence,
    status, closed_at, closed_by, resolution_reason)
  values (v_id::uuid, pg_temp.uid(p_reporter), 'member', pg_temp.uid(p_target), p_conv, 'harassment', 'chat',
    jsonb_build_object('schema', 1), p_status::public.report_status,
    case when p_status = 'dismissed' then now() end, case when p_status = 'dismissed' then pg_temp.uid('MOD') end,
    case when p_status = 'dismissed' then 'An earlier decision on this report.' end);
  return v_id;
end;
$$;

-- The thread of U-DRV and U-ACC (the fixture's C1) with three messages of this file.
\set c1 'a3500000-0000-4000-8000-000000000001'
insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', pg_temp.uid('U-DRV'), 'text', 'b40 rude words from the driver') returning id as bad \gset
insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', pg_temp.uid('U-ACC'), 'text', 'b40 the passenger answers') returning id as ok \gset
insert into public.messages (conversation_id, sender_id, kind, body)
values (:'c1', null, 'system', 'b40 system line') returning id as sys \gset
select id as other from public.messages where conversation_id <> :'c1' limit 1 \gset
select pg_temp.rep(1, 'in_review', :'c1') as r1, pg_temp.rep(2, 'open', :'c1') as ropen,
  pg_temp.rep(3, 'in_review', null) as rnone, pg_temp.rep(4, 'escalated', :'c1') as resc,
  pg_temp.rep(5, 'dismissed', :'c1') as rclosed \gset

-- Reading.
create temp table seen as select pg_temp.view_('MOD', :'r1') as v;
select is((select count(*) from seen, jsonb_array_elements(v -> 'messages') as m
  where (m ->> 'id')::bigint in (:bad, :ok, :sys)), 3::bigint, 'the moderator reads the thread');
select is((select jsonb_agg(m ->> 'sender' order by (m ->> 'id')::bigint) from seen, jsonb_array_elements(v -> 'messages') as m
  where (m ->> 'id')::bigint in (:bad, :ok, :sys)), '["target", "reporter", "system"]'::jsonb, 'senders by their part');
select is((select v ->> 'truncated' from seen), 'false', 'a short thread is whole');
select is((select count(*) from private.audit_log as a where a.action = 'report.conversation_view'
  and a.entity_id = :'r1' and a.actor_id = pg_temp.uid('MOD') and a.reason = 'Checking the reported exchange.'), 1::bigint,
  'the read is audited with its reason');
select is(pg_temp.view_('MOD', :'rnone') ->> 'message', 'conversation_not_attached', 'no thread, no read');
select is(pg_temp.view_('MOD', pg_temp.rep(6, 'open', :'c1', 'MOD')) ->> 'message', 'not_found',
  'the staff member who filed it reads nothing');
select is(pg_temp.run_as('MOD', format('select public.admin_get_report_conversation(%L, %L)', :'r1', 'short')) ->> 'message',
  'reason_required', 'a reason is required');

-- Removing: refusals first.
select is(pg_temp.remove('MOD', :'ropen', :bad) ->> 'message', 'invalid_state', 'an untaken report is not acted on');
select is(pg_temp.remove('MOD', :'rclosed', :bad) ->> 'message', 'invalid_state', 'nor a closed one');
select is(pg_temp.remove('MOD', :'resc', :bad) ->> 'message', 'forbidden', 'an escalated report is an admin''s');
select is(pg_temp.remove('MOD', :'rnone', :bad) ->> 'message', 'conversation_not_attached', 'no thread, no removal');
select is(pg_temp.remove('MOD', :'r1', :other) ->> 'message', 'not_found', 'a message of another thread is not found');
select is(pg_temp.remove('MOD', :'r1', :sys) ->> 'message', 'invalid_input', 'a system line is not removed');
select is(pg_temp.remove('MOD', pg_temp.rep(7, 'in_review', :'c1', 'U-ACC', 'MOD'), :bad) ->> 'message',
  'self_action_forbidden', 'never on a report about oneself');
select is(pg_temp.remove('MOD', pg_temp.rep(8, 'in_review', :'c1', 'U-ACC', 'ADM'), :bad) ->> 'message', 'forbidden',
  'a report about a staff member is an admin''s');
select is((select count(*) from public.messages where hidden_at is not null and id in (:bad, :ok, :sys)), 0::bigint,
  'no refusal removed anything');

-- Removing.
create temp table done as select pg_temp.remove('MOD', :'r1', :bad, 'b4000000-0000-4000-8000-000000000001') as v;
select is((select v ->> 'message_id' from done), :'bad', 'the removal answers with the message');
select isnt((select hidden_at from public.messages where id = :bad), null, 'the message is hidden');
select is((select body from public.messages where id = :bad), 'b40 rude words from the driver', 'its text is kept');
select is((select count(*) from public.moderation_actions as m where m.action = 'remove_content' and m.content_kind = 'message'
  and m.content_ref = :'bad' and m.target_user_id = pg_temp.uid('U-DRV') and m.report_ids = array[:'r1'::uuid]), 1::bigint,
  'one remove_content action against its author');
select is((select count(*) from private.audit_log as a where a.action = 'moderation.remove_message' and a.entity_id = :'r1'
  and a.diff = jsonb_build_object('content_ref', jsonb_build_array(null, :bad))), 1::bigint, 'one audit row on the report, no text in it');
select is((select jsonb_agg(p.code order by p.code) from public.notifications as n join tests.personas as p
  on p.user_id = n.user_id where n.type = 'content.removed'), '["U-DRV"]'::jsonb, 'only the author is told');
select is((select status::text from public.reports where id = :'r1'), 'in_review', 'the report is decided apart');
select is(pg_temp.remove('MOD', :'r1', :bad, 'b4000000-0000-4000-8000-000000000001'), (select v from done),
  'a retry of the same request answers the same');
select is(pg_temp.remove('MOD', :'r1', :bad) ->> 'message', 'invalid_state', 'a removed message is not removed twice');

-- What each side then sees.
select is(pg_temp.run_as('U-ACC', format('select to_jsonb(count(*)) from public.messages where id = %s', :bad)), '0'::jsonb,
  'the other member''s direct select no longer returns it');
select is(pg_temp.run_as('U-DRV', format('select to_jsonb(count(*)) from public.messages where id = %s', :bad)), '0'::jsonb,
  'nor the author''s');
select is(pg_temp.run_as('U-ACC', format('select to_jsonb(count(*)) from public.messages where id = %s', :ok)), '1'::jsonb,
  'the other messages stay readable');
select is((select m -> 'body' from jsonb_array_elements(pg_temp.run_as('U-ACC',
  format('select public.list_messages(%L)', :'c1')) -> 'messages') as m where (m ->> 'id')::bigint = :bad), 'null'::jsonb,
  'the app gets the row without its text');
select is((select m ->> 'body' from jsonb_array_elements(pg_temp.view_('ADM', :'r1') -> 'messages') as m
  where (m ->> 'id')::bigint = :bad and (m ->> 'removed')::boolean), 'b40 rude words from the driver',
  'staff still read it, marked removed');

-- The reporter's own export names the reads of their report (08 §20.10).
select ok(exists (select 1 from jsonb_array_elements(private.export_data(pg_temp.uid('U-ACC')) -> 'staff_access') as x
  where x ->> 'action' = 'report.conversation_view' and x ->> 'role' = 'moderator'), 'the export lists the conversation read');

-- The other refusals of a removal, and an admin on an escalated report.
select pg_temp.rep(9, 'in_review', :'c1', 'MOD') as rmine \gset
select is(pg_temp.remove('MOD', :'rmine', :ok) ->> 'message', 'involved_party', 'never on a report one filed');
select is(pg_temp.remove('MOD', :'r1', :ok, 'b4000000-0000-4000-8000-000000000001') ->> 'message', 'idempotency_key_reused',
  'a request id is not reused for another message');
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-ACC'), 'moderator', pg_temp.uid('ADM'), 'a staff author for this test');
select is(pg_temp.remove('MOD', :'r1', :ok) ->> 'message', 'forbidden', 'a staff member''s message is an admin''s');
select is((select hidden_at from public.messages where id = :ok), null, 'and it stays');
select is(pg_temp.remove('ADM', :'resc', :ok) ->> 'message_id', :'ok', 'an admin removes it, on an escalated report');

-- 06 §6.5: 20 reads an hour.
select pg_temp.view_('MOD', :'r1') from generate_series(1, 19);
select is(pg_temp.view_('MOD', :'r1') ->> 'message', 'rate_limited', 'the 21st read in an hour is refused');
select ok(pg_temp.view_('ADM', :'r1') ? 'messages', 'another staff member has their own count');

-- 06 §9.3: up to 500 messages, the newest, and the answer says when some are left out.
insert into public.messages (conversation_id, sender_id, kind, body)
select :'c1', pg_temp.uid('U-ACC'), 'text', 'b40 long thread ' || g from generate_series(1, 500) as g;
create temp table long as select pg_temp.view_('ADM', :'r1') as v;
select is((select jsonb_build_array(jsonb_array_length(v -> 'messages'), v -> 'truncated',
  v -> 'messages' -> 499 ->> 'body') from long), '[500, true, "b40 long thread 500"]'::jsonb,
  'a long thread gives its newest 500, oldest first');
select ok(not exists (select 1 from long, jsonb_array_elements(v -> 'messages') as m where (m ->> 'id')::bigint = :bad),
  'the older ones are left out');

select * from finish();
rollback;
