-- B20 (design 06 §3.2 "Audit trail of one ... contest ... or user they can open", §8.2, §10): the trail of one contest
-- ('dispute') and of one member ('user'), under the audit list's rules on who sees what (20261222610000). Rows are
-- written as the owner. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(25);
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

create function pg_temp.trail(p_code text, p_id uuid, p_entity text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_entity_audit(%L, %L::uuid)', p_entity, p_id))
$$;
create function pg_temp.actions(p_code text, p_id uuid, p_entity text) returns text
language sql as $$
  with x as (select pg_temp.trail(p_code, p_id, p_entity) as j)
  select case when jsonb_typeof(x.j) = 'array' then coalesce((
    select string_agg(e ->> 'action', ' ' order by o) from jsonb_array_elements(x.j) with ordinality as t (e, o)), '')
    else 'refused: ' || (x.j ->> 'message') end
  from x
$$;
create function pg_temp.log(p_actor text, p_action text, p_entity text, p_id uuid) returns bigint
language sql as $$
  select private.audit(pg_temp.uid(p_actor), p_action, p_entity, p_id::text, '{}'::jsonb,
    case when (private.audit_catalogue() -> p_action ->> 'reason')::boolean then 'A fictitious reason for the test.' end)
$$;

-- A contest: DP1 of the fixtures (U-ACC against U-DRV).
create temp table c as select d.id from public.disputes as d where d.opened_by = pg_temp.uid('U-ACC') limit 1;
grant select on c to authenticated;
select is(pg_temp.actions('MOD', (select id from c), 'dispute'), '', 'a contest nobody has acted on: an empty trail');
select pg_temp.log('MOD', 'dispute.view', 'dispute', (select id from c)) \g /dev/null
select pg_temp.log('ADM', 'dispute.resolve', 'dispute', (select id from c)) \g /dev/null
select is(pg_temp.actions('MOD', (select id from c), 'dispute'), 'dispute.resolve',
  'the decision is in the trail; a page visit is not');
update public.disputes set against_user_id = pg_temp.uid('MOD') where id = (select id from c);
select is(pg_temp.trail('MOD', (select id from c), 'dispute') ->> 'message', 'not_found', 'a party to the contest gets not_found');
select is(pg_temp.actions('ADM', (select id from c), 'dispute'), 'dispute.resolve', 'another admin still reads it');

-- A member: U-UNR.
select pg_temp.log('MOD', 'user.view', 'user', pg_temp.uid('U-UNR')) \g /dev/null
select is(pg_temp.actions('MOD', pg_temp.uid('U-UNR'), 'user'), '', 'page visits are not in a member''s trail');
insert into public.moderation_actions (target_user_id, moderator_id, action, reason, user_message)
values (pg_temp.uid('U-UNR'), pg_temp.uid('MOD'), 'warn', 'A fictitious reason for the test.', 'A warning.');
select pg_temp.log('MOD', 'moderation.warn', 'user', pg_temp.uid('U-UNR')) \g /dev/null
select pg_temp.log('ADM', 'role.grant', 'user', pg_temp.uid('U-UNR')) \g /dev/null
select is(pg_temp.actions('ADM', pg_temp.uid('U-UNR'), 'user'), 'role.grant moderation.warn', 'an admin reads decisions and roles');
select is(pg_temp.actions('MOD', pg_temp.uid('U-UNR'), 'user'), 'moderation.warn', 'role changes are an admin''s to read');
select pg_temp.log('U-UNR', 'account.deletion_requested', 'user', pg_temp.uid('U-UNR')) \g /dev/null
select is(pg_temp.actions('ADM', pg_temp.uid('U-UNR'), 'user'), 'account.deletion_requested role.grant moderation.warn',
  'an admin reads a deletion request');
select is(pg_temp.actions('MOD', pg_temp.uid('U-UNR'), 'user'), 'moderation.warn', 'a moderator does not');

-- A decision that closed a report the reader filed: not theirs to learn, as admin_get_user withholds it.
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status)
values ('a2000000-0000-4000-8000-000000000901', pg_temp.uid('ADM'), 'member', pg_temp.uid('U-REQ'), 'harassment', 'chat',
  jsonb_build_object('schema', 1), 'open');
insert into public.moderation_actions (target_user_id, moderator_id, action, reason, user_message, report_ids)
values (pg_temp.uid('U-REQ'), pg_temp.uid('MOD'), 'warn', 'A fictitious reason for the test.', 'A warning.',
  array['a2000000-0000-4000-8000-000000000901']::uuid[]);
select pg_temp.log('MOD', 'moderation.warn', 'user', pg_temp.uid('U-REQ')) \g /dev/null
select is(pg_temp.actions('ADM', pg_temp.uid('U-REQ'), 'user'), '', 'the reporter does not read the decision on their report');
select is(pg_temp.actions('MOD', pg_temp.uid('U-REQ'), 'user'), 'moderation.warn', 'another moderator does');

-- A decision about the reader.
insert into public.moderation_actions (target_user_id, moderator_id, action, reason, user_message)
values (pg_temp.uid('MOD'), pg_temp.uid('ADM'), 'warn', 'A fictitious reason for the test.', 'A warning.');
select pg_temp.log('ADM', 'moderation.warn', 'user', pg_temp.uid('MOD')) \g /dev/null
select is(pg_temp.actions('MOD', pg_temp.uid('MOD'), 'user'), '', 'nobody reads who decided about them, or why');
select is(pg_temp.actions('ADM', pg_temp.uid('MOD'), 'user'), 'moderation.warn', 'the deciding admin does');

-- A decision that closed a report since deleted: nobody can tell who was a party to it (admin_list_audit's rule).
insert into public.moderation_actions (target_user_id, moderator_id, action, reason, user_message, report_ids)
values (pg_temp.uid('U-DRV'), pg_temp.uid('MOD'), 'warn', 'A fictitious reason for the test.', 'A warning.',
  array['a2000000-0000-4000-8000-000000000999']::uuid[]);
select pg_temp.log('MOD', 'moderation.warn', 'user', pg_temp.uid('U-DRV')) \g /dev/null
select is(pg_temp.actions('ADM', pg_temp.uid('U-DRV'), 'user'), '',
  'a decision whose report was deleted is not named to another reader');
select is(pg_temp.actions('MOD', pg_temp.uid('U-DRV'), 'user'), 'moderation.warn', 'the deciding moderator reads it');

-- A ban that closed the reader's report takes the role.revoke it writes with it.
insert into public.moderation_actions (target_user_id, moderator_id, action, reason, user_message, report_ids)
values (pg_temp.uid('U-PAST'), pg_temp.uid('MOD'), 'ban', 'A fictitious reason for the test.', 'A ban.',
  array['a2000000-0000-4000-8000-000000000901']::uuid[]);
select pg_temp.log('MOD', 'moderation.ban', 'user', pg_temp.uid('U-PAST')) \g /dev/null
select pg_temp.log('MOD', 'role.revoke', 'user', pg_temp.uid('U-PAST')) \g /dev/null
select is(pg_temp.actions('ADM', pg_temp.uid('U-PAST'), 'user'), '', 'the reporter reads neither the ban nor its role change');
select is(pg_temp.actions('MOD', pg_temp.uid('U-PAST'), 'user'), 'moderation.ban', 'the banning moderator reads the ban');

-- A lift follows the report of the decision it lifts.
insert into public.moderation_actions (target_user_id, moderator_id, action, reason, user_message, lifts_action_id)
select m.target_user_id, m.moderator_id, 'lift', 'A fictitious reason for the test.', 'A lift.', m.id
from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-REQ') and m.action = 'warn';
select pg_temp.log('MOD', 'moderation.lift', 'user', pg_temp.uid('U-REQ')) \g /dev/null
select is(pg_temp.actions('ADM', pg_temp.uid('U-REQ'), 'user'), '', 'the reporter does not read the lift either');
select is(pg_temp.actions('MOD', pg_temp.uid('U-REQ'), 'user'), 'moderation.lift moderation.warn', 'another moderator does');

-- An audit row whose decision row is gone: what it closed is unknown.
select pg_temp.log('MOD', 'moderation.suspend', 'user', pg_temp.uid('U-NEW')) \g /dev/null
select is(pg_temp.actions('ADM', pg_temp.uid('U-NEW'), 'user') ~ 'moderation.suspend', false,
  'a decision with no row of its own is left out for another reader');
select is(pg_temp.actions('MOD', pg_temp.uid('U-NEW'), 'user') ~ 'moderation.suspend', true, 'its author reads it');

select is(pg_temp.trail('ADM', '5f200000-0000-4000-8000-000000000001', 'user') ->> 'message', 'not_found', 'an unknown member');
select is(pg_temp.trail('ADM', '5f200000-0000-4000-8000-000000000001', 'dispute') ->> 'message', 'not_found', 'an unknown contest');
select is(pg_temp.trail('MOD', pg_temp.uid('U-UNR'), 'vehicle') ->> 'message', 'invalid_input', 'another entity is refused');
select is(pg_temp.trail('MOD', pg_temp.uid('U-UNR'), null) ->> 'message', 'invalid_input', 'and no entity at all');

select * from finish();
rollback;
