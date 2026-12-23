-- B20 (design 06 §9.11, §10; 08 §13.4): admin_list_audit, the console's Audit log page. Admins with MFA read the
-- trail newest first, filtered by Beirut date range, actor, action prefix and entity, keyset on (at, id), and every
-- read is audited (08: "the read itself is audited"). Who may execute it is the generated matrix
-- (supabase/tests/rpc/). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(55);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona, keeping its effects: its jsonb result, or {state, message, detail} when it raises.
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

create function pg_temp.list(p_filter jsonb default '{}', p_cursor jsonb default null, p_limit int default 25,
  p_code text default 'ADM') returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_list_audit(%L::jsonb, %L::jsonb, %s)', p_filter, p_cursor, p_limit))
$$;
create function pg_temp.entities(p_dto jsonb) returns text[]
language sql as $$
  -- A refused call has no rows: it must never read as an empty list.
  select case when p_dto ? 'rows' then
    (select coalesce(array_agg(e ->> 'entity_id' order by o), '{}') from jsonb_array_elements(p_dto -> 'rows') with ordinality as t (e, o))
  else array['refused: ' || coalesce(p_dto ->> 'message', '?')] end
$$;
-- A row written at a chosen instant, as the owner (private.audit always stamps now()).
create function pg_temp.row_at(p_at timestamptz, p_id text, p_action text default 'role.grant', p_actor text default 'ADM',
  p_entity text default 'unit') returns bigint
language sql as $$
  insert into private.audit_log (at, actor_id, actor_kind, action, entity, entity_id, reason)
  values (p_at, pg_temp.uid(p_actor), 'member', p_action, p_entity, p_id, 'a fictitious reason') returning id
$$;

-- 1. Who may call (06 §5.2): admins with MFA only.
select is(pg_temp.list(p_code => 'MOD') ->> 'message', 'forbidden', 'a moderator gets forbidden');
select is(pg_temp.list(p_code => 'U-UNR') ->> 'message', 'forbidden', 'a member gets forbidden');
select is(pg_temp.run_as('ADM', 'select public.admin_list_audit()', true) ->> 'message', 'mfa_required', 'an admin before MFA may not read');

-- 2. The trail cannot be changed (06 §9.11).
select is(pg_temp.run_as('ADM', $q$update private.audit_log set reason = 'x'$q$) ->> 'state', '42501',
  'update audit_log as authenticated fails');
select throws_ok($$update private.audit_log set reason = 'x'$$, null, null, 'as the owner the trigger raises');

-- 3. Rows, newest first; the default range is the last 7 Beirut days.
select pg_temp.row_at(now() - interval '3 days', 'u-old');
select pg_temp.row_at(now() - interval '1 day', 'u-new');
select pg_temp.row_at(now() - interval '10 days', 'u-before');
select is(pg_temp.entities(pg_temp.list('{"entity": "unit"}')), array['u-new', 'u-old'], 'newest first, the last 7 days by default');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.list('{"entity": "unit"}') #> '{rows,0}') as k),
  array['action', 'actor', 'at', 'diff', 'entity', 'entity_id', 'id', 'reason', 'withheld'], 'a row carries no hash or request id');
select is(pg_temp.list('{"entity": "unit"}') #>> '{rows,0,actor,display_name}', 'Joseph Chahine', 'the actor is named');
select is(pg_temp.list('{"entity": "unit"}') #>> '{rows,0,reason}', 'a fictitious reason', 'with the full reason');
select is(pg_temp.list('{"action": "role.bootstrap"}') #> '{rows,0,actor}', 'null'::jsonb, 'the system has no actor');

-- 4. Beirut days: 23:30 Beirut on 1 March is inside to = 1 March; 00:30 on 2 March is not (UTC+2 then).
select pg_temp.row_at('2026-03-01 21:30+00', 'u-late', p_entity => 'day');
select pg_temp.row_at('2026-03-01 22:30+00', 'u-next', p_entity => 'day');
select is(pg_temp.entities(pg_temp.list('{"entity": "day", "from": "2026-03-01", "to": "2026-03-01"}')), array['u-late'],
  'the range is in Beirut days');
select is(pg_temp.entities(pg_temp.list('{"entity": "day", "from": "2026-03-02", "to": "2026-03-02"}')), array['u-next'],
  'whatever UTC says');
select is(pg_temp.list('{"from": "2025-01-01", "to": "2026-01-01"}') ? 'rows', true, '366 days are allowed');
select is(pg_temp.list('{"from": "2025-01-01", "to": "2026-01-02"}') #>> '{detail,rule}', 'max_range', '367 are refused');
select is(pg_temp.list('{"from": "2026-03-02", "to": "2026-03-01"}') #>> '{detail,rule}', 'range', 'from after to is refused');

-- 5. Filters.
select pg_temp.row_at(now() - interval '2 hours', 'm-1', 'moderation.warn', 'MOD', 'f');
select pg_temp.row_at(now() - interval '1 hour', 'm-2', 'report.view', 'ADM', 'f');
select is(pg_temp.entities(pg_temp.list('{"entity": "f", "action": "moderation."}')), array['m-1'], 'by action prefix');
select is(pg_temp.entities(pg_temp.list(jsonb_build_object('entity', 'f', 'actor_id', pg_temp.uid('MOD')))), array['m-1'], 'by actor');
select is(pg_temp.entities(pg_temp.list('{"entity": "f", "entity_id": "m-2"}')), array['m-2'], 'by entity id');
select is(pg_temp.list('{"nope": 1}') #>> '{detail,rule}', 'key', 'an unknown filter key is refused');
select is(pg_temp.list('{"from": "tomorrow"}') #>> '{detail,rule}', 'value', 'a date is YYYY-MM-DD');
select is(pg_temp.list('{"from": "2026-02-30"}') #>> '{detail,rule}', 'value', 'and a real one');
select is(pg_temp.list('{"actor_id": "x"}') #>> '{detail,rule}', 'value', 'an actor is a uuid');
select is(pg_temp.list('{"action": "a%"}') #>> '{detail,rule}', 'value', 'no wildcard in the prefix');
select is(pg_temp.list('{"entity_id": "a@b.test"}') #>> '{detail,rule}', 'value', 'an entity id is an id');
select is(pg_temp.list('[]') #>> '{detail,rule}', 'object', 'the filter is an object');

-- 6. Keyset on (at, id): two rows at one instant are split by id, and no row is read twice.
select pg_temp.row_at(now() - interval '5 hours', 'k-1', p_entity => 'key');
select pg_temp.row_at(now() - interval '5 hours', 'k-2', p_entity => 'key');
select pg_temp.row_at(now() - interval '6 hours', 'k-3', p_entity => 'key');
select is(pg_temp.entities(pg_temp.list('{"entity": "key"}', p_limit => 1)), array['k-2'], 'page 1');
select is(pg_temp.entities(pg_temp.list('{"entity": "key"}', pg_temp.list('{"entity": "key"}', p_limit => 1) -> 'next_cursor', 2)),
  array['k-1', 'k-3'], 'the next page starts after the cursor');
select is(pg_temp.list('{"entity": "key"}', p_limit => 3) -> 'next_cursor', 'null'::jsonb, 'no cursor after the last row');
select is(pg_temp.list('{"entity": "key"}', '{"at": "x", "id": 1}') #>> '{detail,field}', 'cursor', 'a bad cursor is refused');
select is(jsonb_array_length(pg_temp.list('{}', p_limit => 1000) -> 'rows') <= 50, true, 'a page holds 50 rows at most');

-- 7. The read is audited: who read, and which filter; never an id that is not a uuid.
create temp table n0 as select count(*) as n from private.audit_log where action = 'audit.view';
select pg_temp.list('{"entity": "key", "entity_id": "k-1"}');
select is((select count(*) from private.audit_log where action = 'audit.view'), (select n + 1 from n0), 'each read writes audit.view');
select is((select actor_id from private.audit_log where action = 'audit.view' order by id desc limit 1), pg_temp.uid('ADM'), 'by the reader');
select is((select diff -> 'filter' from private.audit_log where action = 'audit.view' order by id desc limit 1),
  jsonb_build_object('entity', 'key', 'from', to_char((now() at time zone 'Asia/Beirut')::date - 6, 'YYYY-MM-DD'),
    'to', to_char((now() at time zone 'Asia/Beirut')::date, 'YYYY-MM-DD')), 'with the filter used');

-- 8. An admin who is a party (06 R-11). ADM is the party; MOD, made an admin here, is the control who is not.
insert into public.user_roles (user_id, role, reason) values (pg_temp.uid('MOD'), 'admin', 'fictitious test role');

-- A report about ADM (U-REQ files it) and one ADM filed (about U-UNR).
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status)
select x.id::uuid, pg_temp.uid(x.reporter), 'member', pg_temp.uid(x.target), 'harassment', 'chat',
  jsonb_build_object('schema', 1), 'open'
from (values ('a2000000-0000-4000-8000-000000000801', 'U-REQ', 'ADM'),
             ('a2000000-0000-4000-8000-000000000802', 'ADM', 'U-UNR')) as x (id, reporter, target);
select private.audit(pg_temp.uid('U-REQ'), 'report.create', 'report', 'a2000000-0000-4000-8000-000000000801',
  jsonb_build_object('target_kind', 'member'));
select is(pg_temp.entities(pg_temp.list('{"entity": "report", "entity_id": "a2000000-0000-4000-8000-000000000801"}')),
  '{}'::text[], 'a report about the reader is not listed, so its reporter stays unnamed');
select is(pg_temp.entities(pg_temp.list('{"entity": "report", "entity_id": "a2000000-0000-4000-8000-000000000801"}', p_code => 'MOD')),
  array['a2000000-0000-4000-8000-000000000801'], 'another admin reads it');
-- That admin's read is itself a row naming the report: the reader who is a party does not get it either.
select is(
  (select count(*) from jsonb_array_elements(pg_temp.list(jsonb_build_object('action', 'audit.view', 'actor_id', pg_temp.uid('MOD'))) -> 'rows') as e
   where e #>> '{diff,filter,entity_id}' = 'a2000000-0000-4000-8000-000000000801'), 0::bigint,
  'nor the audit.view rows that name it');
insert into private.audit_log (actor_id, actor_kind, action, entity, entity_id, diff)
values (pg_temp.uid('MOD'), 'member', 'report.conversation_view', 'conversation', 'conv-801',
  '{"report_id": "a2000000-0000-4000-8000-000000000801"}');
select is(pg_temp.entities(pg_temp.list('{"entity": "conversation"}')), '{}'::text[], 'nor a row whose diff names it');
select is(pg_temp.entities(pg_temp.list('{"entity": "conversation"}', p_code => 'MOD')), array['conv-801'], 'the control sees it');

-- Decisions by MOD, as the console's sanction writers record them (action, its audit row, and a ban's role.revoke).
create function pg_temp.sanction(p_n int, p_target text, p_action text, p_reason text, p_reports uuid[], p_lifts int default null)
returns void language plpgsql as $$
declare
  v_id constant uuid := format('a4000000-0000-4000-8000-0000000008%s', lpad(p_n::text, 2, '0'));
  v_lifts constant uuid := case when p_lifts is not null then format('a4000000-0000-4000-8000-0000000008%s', lpad(p_lifts::text, 2, '0'))::uuid end;
begin
  insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, reason, user_message, report_ids, lifts_action_id)
  values (v_id, pg_temp.uid(p_target), pg_temp.uid('MOD'), p_action::public.moderation_action_kind, now(), p_reason,
    'A fictitious message to the member.', p_reports, v_lifts);
  perform private.audit(pg_temp.uid('MOD'), 'moderation.' || p_action, 'user', pg_temp.uid(p_target)::text,
    case when v_lifts is null then '{}'::jsonb else jsonb_build_object('lifts_action_id', v_lifts) end, p_reason);
  if p_action = 'ban' then
    perform private.audit(pg_temp.uid('MOD'), 'role.revoke', 'user', pg_temp.uid(p_target)::text, '{"role": "moderator"}', p_reason);
  end if;
end;
$$;
-- One row of a member's trail as a reader gets it: {withheld, actor, reason, diff}.
create function pg_temp.seen(p_target text, p_action text, p_code text default 'ADM') returns jsonb
language sql as $$
  select jsonb_build_array(e -> 'withheld', e #> '{actor,display_name}', e -> 'reason', e -> 'diff' = 'null'::jsonb)
  from jsonb_array_elements(pg_temp.list(jsonb_build_object('action', p_action, 'entity_id', pg_temp.uid(p_target)), p_code => p_code) -> 'rows') as e
  limit 1
$$;

select pg_temp.sanction(1, 'ADM', 'warn', 'A fictitious warning about the reader.', '{}');
select is(pg_temp.seen('ADM', 'moderation.warn'), '[true, null, null, true]'::jsonb,
  'a decision about the reader has no actor, reason or diff');
select is(pg_temp.entities(pg_temp.list(jsonb_build_object('actor_id', pg_temp.uid('MOD'), 'entity_id', pg_temp.uid('ADM'),
  'action', 'moderation.'))), '{}'::text[], 'and the actor filter does not reveal who decided');
-- A ban that closed the report ADM filed: the ban and the role it took are both withheld.
select pg_temp.sanction(2, 'U-UNR', 'ban', 'A fictitious ban closing the reader''s report.',
  array['a2000000-0000-4000-8000-000000000802']::uuid[]);
select is(pg_temp.seen('U-UNR', 'moderation.ban'), '[true, null, null, true]'::jsonb, 'a decision that closed the reader''s report');
select is(pg_temp.seen('U-UNR', 'role.revoke'), '[true, null, null, true]'::jsonb, 'and the role the ban revoked');
select is(pg_temp.entities(pg_temp.list(jsonb_build_object('actor_id', pg_temp.uid('MOD'), 'entity_id', pg_temp.uid('U-UNR')))),
  '{}'::text[], 'neither matches the actor filter');
select pg_temp.sanction(3, 'U-UNR', 'lift', 'A fictitious lift of that ban.', '{}', 2);
select is(pg_temp.seen('U-UNR', 'moderation.lift'), '[true, null, null, true]'::jsonb, 'nor who lifted it');
-- A ban and a plain revoke that have nothing to do with the reader stay readable.
select pg_temp.sanction(4, 'U-SUS', 'warn', 'An unrelated fictitious warning.', '{}');
select is(pg_temp.seen('U-SUS', 'moderation.warn'), '[false, "Lina Fares", "An unrelated fictitious warning.", false]'::jsonb,
  'an unrelated decision is shown');
select private.audit(pg_temp.uid('MOD'), 'role.revoke', 'user', pg_temp.uid('U-ACC')::text, '{"role": "moderator"}',
  'an ordinary fictitious revoke');
select is(pg_temp.seen('U-ACC', 'role.revoke') -> 0, 'false'::jsonb, 'an ordinary revoke is shown');

-- A block's cancellation names the blocker: the other member of the booking does not see it.
update public.bookings set passenger_id = pg_temp.uid('ADM') where id = 'a3300000-0000-4000-8000-000000000001';
select private.audit(pg_temp.uid('U-DRV'), 'block.system_cancel', 'booking', 'a3300000-0000-4000-8000-000000000001',
  jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001'));
select is(pg_temp.entities(pg_temp.list('{"action": "block.system_cancel"}')), '{}'::text[],
  'the blocked member does not learn who blocked them');
select is(pg_temp.entities(pg_temp.list('{"action": "block.system_cancel"}', p_code => 'MOD')),
  array['a3300000-0000-4000-8000-000000000001'], 'another admin reads it');

select pg_temp.list('{"entity_id": "a3300000-0000-4000-8000-000000000001", "action": "block."}', p_code => 'MOD');
select is(pg_temp.entities(pg_temp.list('{"action": "audit.view"}')) is not null
  and not exists (select 1 from jsonb_array_elements(pg_temp.list('{"action": "audit.view"}') -> 'rows') as e
                  where e #>> '{diff,filter,entity_id}' = 'a3300000-0000-4000-8000-000000000001'), true,
  'nor another admin''s read that asked for that booking');
select ok(exists (select 1 from jsonb_array_elements(pg_temp.list('{"action": "audit.view"}', p_code => 'MOD') -> 'rows') as e
                  where e #>> '{diff,filter,entity_id}' = 'a3300000-0000-4000-8000-000000000001'),
  'which the other admin does see');

-- The reader's own reads are always listed: one missing would tell them a block cancelled that booking.
select pg_temp.list('{"entity_id": "a3300000-0000-4000-8000-000000000001", "action": "zz"}');
select ok(exists (select 1 from jsonb_array_elements(pg_temp.list('{"action": "audit.view"}') -> 'rows') as e
                  where e #>> '{diff,filter,action}' = 'zz'
                    and e #>> '{diff,filter,entity_id}' = 'a3300000-0000-4000-8000-000000000001'),
  'the reader''s own read of it is still listed');

-- After 12 months the pseudonymising job (B43) empties a booking of its members, so nobody can be checked against it.
update public.bookings set status = 'cancelled_by_system', cancelled_at = now(), passenger_id = null, driver_id = null
where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.entities(pg_temp.list('{"action": "block.system_cancel"}')), '{}'::text[],
  'the blocked member still does not learn who blocked them');
select is(pg_temp.entities(pg_temp.list('{"action": "block.system_cancel"}', p_code => 'MOD')), '{}'::text[],
  'and no admin reads a cancellation whose booking names nobody');

-- DP1, the fixtures' contest, with ADM as its contester.
update public.disputes set opened_by = pg_temp.uid('ADM') where id = 'a3800000-0000-4000-8000-0000000000d1';
select private.audit(pg_temp.uid('MOD'), 'dispute.view', 'dispute', 'a3800000-0000-4000-8000-0000000000d1',
  '{"subject": "passenger_no_show"}');
select is(pg_temp.entities(pg_temp.list('{"entity": "dispute"}')), '{}'::text[], 'a contest of the reader is not listed');
select is(pg_temp.entities(pg_temp.list('{"entity": "dispute"}', p_code => 'MOD')),
  array['a3800000-0000-4000-8000-0000000000d1'], 'another admin reads it');

select * from finish();
rollback;
