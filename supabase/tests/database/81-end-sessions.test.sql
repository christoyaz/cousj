-- B40, 08 §5.8: a suspension and a ban end the member's sessions, so the next token refresh fails and they sign in
-- again (to the restricted state). A warning and a refused sanction end nothing. Fictitious people; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message} when
-- it raises.
create function pg_temp.run_as(p_code text, p_sql text, p_stale boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, p_stale);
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
create function pg_temp.preview(p_code text, p_user text, p_action text) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_preview_sanction(%L::uuid, %L)',
    pg_temp.uid(p_user), p_action)) $$;
create function pg_temp.apply(p_code text, p_user text, p_action text, p_reason text default 'Repeated rude messages.',
  p_message text default null, p_reports text default '{}', p_key text default null) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_apply_sanction(%L::uuid, %L, %L, %L, %L::uuid[], %L::uuid, %L)',
    pg_temp.uid(p_user), p_action, p_reason, p_message, p_reports, p_key,
    case when p_action <> 'warn' then 'other' end)) $$;
-- One session and its refresh token for a persona.
create function pg_temp.sign_in(p_code text) returns void language sql as $$
  with s as (
    insert into auth.sessions (id, user_id, created_at, updated_at)
    values (gen_random_uuid(), pg_temp.uid(p_code), now(), now()) returning id, user_id)
  insert into auth.refresh_tokens (token, user_id, session_id, revoked, created_at, updated_at)
  select 'fictitious-' || s.id, s.user_id::text, s.id, false, now(), now() from s $$;
create function pg_temp.signed_in(p_code text) returns text language sql as $$
  select (select count(*) from auth.sessions as s where s.user_id = pg_temp.uid(p_code))::text || '/'
      || (select count(*) from auth.refresh_tokens as t where t.user_id = pg_temp.uid(p_code)::text)::text $$;

-- The counted members start with no session; the staff keep the fixtures' one, which the staff guard reads.
delete from auth.sessions
where user_id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'), pg_temp.uid('U-UNR'));
delete from auth.refresh_tokens;
select pg_temp.sign_in(c) from unnest(array['U-DRV', 'U-DRV', 'U-REQ', 'U-UNR']) as c;

select ok(
  not has_function_privilege('anon', 'private.end_user_sessions(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.end_user_sessions(uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.end_user_sessions(uuid)', 'execute'),
  'no client role may end sessions directly');

select is(pg_temp.apply('MOD', 'U-REQ', 'warn') ->> 'status', 'active', 'a warning');
select is(pg_temp.signed_in('U-REQ'), '1/1', 'ends no session');
select is(pg_temp.apply('ADM', 'U-DRV', 'ban') ->> 'message', 'ban_hash_key_missing', 'a ban that is refused');
select is(pg_temp.signed_in('U-DRV'), '2/2', 'ends no session either');

select is(pg_temp.apply('MOD', 'U-REQ', 'suspend_7d') ->> 'status', 'suspended', 'a suspension');
select is(pg_temp.signed_in('U-REQ'), '0/0', 'ends the member''s sessions and their refresh tokens');

select vault.create_secret('fictitious-test-key-b40-sessions', 'ban_hash_key', 'pgTAP only; rolled back');
select is(pg_temp.apply('ADM', 'U-DRV', 'ban') ->> 'status', 'banned', 'a ban');
select is(pg_temp.signed_in('U-DRV'), '0/0', 'ends every session of the member');
select is(pg_temp.signed_in('U-UNR'), '1/1', 'and nobody else''s');

select * from finish();
rollback;
