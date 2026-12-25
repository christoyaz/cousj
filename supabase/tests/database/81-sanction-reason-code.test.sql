-- B40 (S0-82; 05 M09; 02 §6.7.3): the reason category of a suspension or a ban. The moderator picks reason_code from a
-- fixed list; it is stored on the action, never taken from a report; the member reads it on their own account state and
-- their own action row, and no other member does. A warning or a lift has none; an older row has none and the page then
-- shows none. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(24);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- Runs one statement as a persona, keeping its effects: its jsonb result, or {state, message, detail}.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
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
create function pg_temp.apply(p_code text, p_user text, p_action text, p_category text default null,
  p_key text default null) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format(
    'select public.admin_apply_sanction(%L::uuid, %L, %L, p_client_request_id => %L::uuid, p_reason_code => %L)',
    pg_temp.uid(p_user), p_action, 'Repeated rude messages.', p_key, p_category)) $$;
create function pg_temp.state_of(p_user text) returns jsonb language sql as $$
  select pg_temp.run_as(p_user, 'select public.get_my_account_state()') -> 'reason_code' $$;
create function pg_temp.stored(p_user text) returns text language sql as $$
  select m.reason_code from public.moderation_actions as m
  where m.target_user_id = pg_temp.uid(p_user) order by m.created_at desc, (m.reason_code is null), m.id limit 1 $$;

select is(pg_temp.state_of('U-SUS'), 'null'::jsonb, 'an older suspension has no reason category');
select is(pg_temp.state_of('U-BAN'), 'null'::jsonb, 'an older ban has none either');
select is(pg_temp.state_of('U-ACC'), 'null'::jsonb, 'an active member has none');

-- A warning takes no category.
select is(pg_temp.apply('MOD', 'U-UNR', 'warn', 'harassment') ->> 'message', 'invalid_input', 'a warning takes no category');
select is(pg_temp.apply('MOD', 'U-UNR', 'suspend_7d') ->> 'message', 'invalid_input', 'a suspension needs a category');
select is(pg_temp.apply('ADM', 'U-DRV', 'ban') ->> 'message', 'invalid_input', 'a ban needs a category');
select is(pg_temp.apply('MOD', 'U-UNR', 'suspend_7d', 'rude') ->> 'message', 'invalid_input', 'a code off the list is refused');
select is((select count(*) from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-UNR')), 0::bigint,
  'and neither refusal writes a row');

select is(pg_temp.apply('MOD', 'U-UNR', 'suspend_7d', 'false_information', 'a4100000-0000-4000-8000-000000000001') ->> 'action',
  'suspend_7d', 'a moderator suspends with a category');
select is(pg_temp.stored('U-UNR'), 'false_information', 'the row keeps it');
select is(pg_temp.state_of('U-UNR'), '"false_information"'::jsonb, 'the member reads it on their account state');
select is(pg_temp.run_as('U-UNR', $$select jsonb_agg(reason_code) from public.moderation_actions$$),
  '["false_information"]'::jsonb, 'and on their own action row');
select is(pg_temp.run_as('U-ACC', $$select coalesce(jsonb_agg(reason_code), '[]') from public.moderation_actions$$),
  '[]'::jsonb, 'another member reads no row');
select is(pg_temp.apply('MOD', 'U-UNR', 'suspend_7d', 'harassment', 'a4100000-0000-4000-8000-000000000001') ->> 'message',
  'idempotency_key_reused', 'the same request id with another category is not a replay');

-- An older row (from before the category was required): a longer suspension with no category ends last: it is the one shown, so no category shows.
insert into public.moderation_actions (target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason)
values (pg_temp.uid('U-UNR'), pg_temp.uid('MOD'), 'suspend', 30, now(), now() + interval '30 days', 'An older fictitious row.');
select is(pg_temp.state_of('U-UNR'), 'null'::jsonb, 'the suspension that ends last decides what shows');

-- A lifted decision's category is never shown again: the one that still stands is.
select pg_temp.run_as('MOD', format('select public.admin_lift_sanction(%L::uuid, %L)',
  (select m.id from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-UNR') and m.suspend_days = 30),
  'The appeal was upheld.'));
select is(pg_temp.state_of('U-UNR'), '"false_information"'::jsonb, 'after a lift, the suspension left standing shows');

-- A ban with a category, over a suspension.
insert into public.user_roles (user_id, role, granted_by, reason)
  values (pg_temp.uid('U-PIN'), 'admin', pg_temp.uid('ADM'), 'a second admin for this test');
select vault.create_secret(repeat('k', 64), 'ban_hash_key')
  where not exists (select 1 from vault.secrets as s where s.name = 'ban_hash_key');
select is(pg_temp.apply('ADM', 'U-DRV', 'ban', 'unsafe_driving') ->> 'action', 'ban', 'an admin bans with a category');
select is(pg_temp.stored('U-DRV'), 'unsafe_driving', 'the ban row keeps it');
select is(pg_temp.state_of('U-DRV'), '"unsafe_driving"'::jsonb, 'the banned member reads it');

-- The table itself holds the list, for any writer.
create function pg_temp.insert_state(p_action text, p_category text) returns text language plpgsql as $$
begin
  insert into public.moderation_actions (target_user_id, moderator_id, action, suspend_days, ends_at, reason, reason_code)
  values (pg_temp.uid('U-ACC'), pg_temp.uid('MOD'), p_action::public.moderation_action_kind,
    case when p_action = 'suspend' then 7 end, case when p_action = 'suspend' then now() + interval '7 days' end,
    'A direct insert by the test.', p_category);
  return 'ok';
exception when check_violation then return 'check';
end;
$$;
select is(pg_temp.insert_state('warn', 'harassment'), 'check', 'a warning row cannot hold a category');
select is(pg_temp.insert_state('suspend', 'rude'), 'check', 'a code off the list cannot be stored');
select is((select array_agg(pg_temp.insert_state('suspend', c) order by c) from unnest(array['unsafe_driving', 'harassment',
    'false_information', 'repeated_no_shows', 'other']) as c),
  array['ok', 'ok', 'ok', 'ok', 'ok'], 'every listed code is stored');
select is(pg_temp.insert_state('suspend', null), 'ok', 'none is allowed for older rows');
select col_type_is('public', 'moderation_actions', 'reason_code', 'text', 'the column is text');

select * from finish();
rollback;
