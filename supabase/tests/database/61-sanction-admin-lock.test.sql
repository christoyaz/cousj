-- B40 part 4 (design 06 §5.7, 03 §1.8; audit lows L8 for admin_grant_role and admin_revoke_role): a suspension takes the admin
-- rows first, as a ban, a grant and a revoke do, and asks again whether the actor is still staff, so two admins suspending each
-- other cannot both succeed and leave no active admin; a warning takes no lock. One session cannot race, so the test reads the
-- row locks of this transaction with pgrowlocks.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(9);
set local search_path = "$user", public, extensions;
create extension if not exists pgrowlocks with schema extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message} when it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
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
create function pg_temp.apply(p_code text, p_user text, p_action text, p_reason text default 'Repeated rude messages.')
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_apply_sanction(%L::uuid, %L, %L, p_reason_code => %L)',
    pg_temp.uid(p_user), p_action, p_reason, case when p_action <> 'warn' then 'other' end)) $$;
-- The rows of public.user_roles this transaction holds a FOR UPDATE lock on, as 'admin' rows and as other rows.
create function pg_temp.locked(p_admin boolean) returns bigint language sql as $$
  select count(*) from extensions.pgrowlocks('public.user_roles') as l
  join public.user_roles as ur on ur.ctid = l.locked_row
  where (ur.role = 'admin') = p_admin and 'For Update' = any (l.modes) $$;

-- The staff of this file: MOD and ADM (personas), U-PAST a second moderator, U-PIN a second admin.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-PAST'), 'moderator', pg_temp.uid('ADM'), 'a second moderator for the sanction tests'),
  (pg_temp.uid('U-PIN'), 'admin', pg_temp.uid('ADM'), 'a second admin for the sanction tests');

select is(pg_temp.locked(true), 0::bigint, 'nothing holds the admin rows to begin with');

-- A warning changes no standing, so it takes no admin lock.
select is(pg_temp.apply('MOD', 'U-ACC', 'warn') ->> 'status', 'active', 'a moderator warns a member');
select is(pg_temp.locked(true), 0::bigint, 'and the warning takes no admin lock');

-- A suspension takes both admin rows first, whoever the target is (a role granted to the target meanwhile holds the same rows).
select is(pg_temp.apply('MOD', 'U-ACC', 'suspend_7d') ->> 'status', 'suspended', 'a moderator suspends a member who has no role');
select is(pg_temp.locked(true), 2::bigint, 'and the suspension holds both admin rows');
select is(pg_temp.locked(false), 0::bigint, 'and no other staff row');

-- The rules that were there stay: the same refusals, with the same codes.
select is(pg_temp.apply('MOD', 'MOD', 'suspend_7d') ->> 'message', 'self_action_forbidden', 'a moderator cannot suspend themselves');
select is(pg_temp.apply('MOD', 'U-PAST', 'suspend_7d') ->> 'message', 'forbidden', 'a moderator cannot suspend a staff member');
select is(pg_temp.apply('ADM', 'U-PAST', 'suspend_7d') ->> 'status', 'suspended', 'an admin suspends a staff member');

select * from finish();
rollback;
