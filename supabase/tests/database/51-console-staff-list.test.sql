-- B41 part 2 (design 06 §9.6, §10; 08 §5.9; BUILD-STEPS B41): admin_list_staff (an admin, with MFA; every member who
-- holds a staff role, no e-mail, not audited), the step-up of admin_grant_role and admin_revoke_role reading the
-- setting wallet.step_up_max_age (minutes) instead of a fixed 10, and the staff.admin_granted notification to every
-- other admin when an admin is granted. Who may execute what is the generated matrix (supabase/tests/rpc/); the
-- guards that the two role RPCs already had stay proven by 04-identity-roles.test.sql and 46-console-staff.test.sql.
-- Fictitious personas only; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(46);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (aal2 for MOD and ADM by default, p_aal1 for a session before MFA, p_stale for the
-- session whose SSO is 11 minutes old): its result as jsonb, or {state, message, hint} when it raises.
create function pg_temp.run_as(
  p_code text, p_sql text, p_aal1 boolean default false, p_stale boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code, p_stale, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_hint = pg_exception_hint;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.grant_sql(p_target text, p_role text) returns text
language sql stable as $$
  select format('select public.admin_grant_role(%L::uuid, %L::public.staff_role, %L)',
    pg_temp.uid(p_target), p_role, 'staff duty for the demo')
$$;
create function pg_temp.revoke_sql(p_target text, p_role text) returns text
language sql stable as $$
  select format('select public.admin_revoke_role(%L::uuid, %L::public.staff_role, %L)',
    pg_temp.uid(p_target), p_role, 'staff duty has ended')
$$;
create function pg_temp.set_window(p_minutes int) returns void
language sql as $$
  update public.app_settings set value = to_jsonb(p_minutes) where key = 'wallet.step_up_max_age'
$$;
-- The SSO time of a persona's fresh session.
create function pg_temp.sso_age(p_code text, p_age interval) returns void
language sql as $$
  update private.session_sso set sso_at = now() - p_age
  where session_id = (select p.session_id from tests.personas as p where p.code = p_code)
$$;
create function pg_temp.rows_of(p_json jsonb, p_code text) returns jsonb
language sql stable as $$
  select r from jsonb_array_elements(case when jsonb_typeof(p_json) = 'array' then p_json else '[]' end) as r
  where r ->> 'user_id' = pg_temp.uid(p_code)::text
$$;
create function pg_temp.n_rows(p_json jsonb) returns int
language sql stable as $$
  select case when jsonb_typeof(p_json) = 'array' then jsonb_array_length(p_json) end
$$;

-- 1. The list (06 §9.6): the two fixture staff members, in name order (Joseph Chahine, then Lina Fares).
select is(
  pg_temp.run_as('ADM', 'select public.admin_list_staff()') -> 0 ->> 'display_name', 'Joseph Chahine',
  'an admin reads the list, sorted by name');
select is(
  pg_temp.n_rows(pg_temp.run_as('ADM', 'select public.admin_list_staff()')), 2,
  'every member who holds a role is listed once: the admin and the moderator');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(
     pg_temp.run_as('ADM', 'select public.admin_list_staff()') -> 0) as k),
  array['account_status', 'display_name', 'last_sign_in_at', 'mfa_enrolled', 'roles', 'user_id'],
  'a row carries exactly its keys: no e-mail, no reason, no member role');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(
     pg_temp.run_as('ADM', 'select public.admin_list_staff()') -> 0 -> 'roles' -> 0) as k),
  array['granted_at', 'granted_by', 'role'],
  'a role entry carries exactly its keys');
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'roles' -> 0 -> 'granted_by',
  jsonb_build_object('user_id', pg_temp.uid('ADM'), 'display_name', 'Joseph Chahine'),
  'the moderator was granted by the admin, shown as a name chip');
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'ADM') -> 'roles' -> 0 -> 'granted_by',
  'null'::jsonb, 'the bootstrap admin has no granter');
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'ADM') ->> 'account_status', 'active',
  'the account status is shown');
select ok(
  pg_temp.run_as('ADM', 'select public.admin_list_staff()')::text !~* '@|email|demo\.usj\.test',
  'the list holds no e-mail (06 §9.6 lists none)');
select ok(
  (pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'roles' -> 0 ->> 'granted_at')
    ::timestamptz is not null, 'the grant time is shown');
select is(
  pg_temp.run_as('U-UNR', 'select public.admin_list_staff()') ->> 'message', 'forbidden', 'a member cannot list staff');
select is(
  pg_temp.run_as('MOD', 'select public.admin_list_staff()') ->> 'message', 'forbidden', 'a moderator cannot list staff');
select is(
  pg_temp.run_as('ADM', 'select public.admin_list_staff()', true) ->> 'message', 'mfa_required',
  'an admin before MFA cannot list staff');
select is(
  pg_temp.run_as('anon', 'select public.admin_list_staff()') ->> 'state', '42501', 'anon cannot execute it');
select is(
  pg_temp.run_as('svc', 'select public.admin_list_staff()') ->> 'state', '42501', 'service_role cannot execute it');
-- A read: no audit row (06 §10 lists none for it).
select is(
  (select count(*) from private.audit_log as a where a.action = 'staff.list'), 0::bigint,
  'listing staff writes no audit row');
select is(
  (select count(*) from private.audit_log as a where a.actor_id = pg_temp.uid('ADM') and a.at >= now()), 0::bigint,
  'and none by the admin at all');

-- 2. The last console sign-in is the member's latest console.session_start.
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'last_sign_in_at', 'null'::jsonb,
  'a staff member who never signed in to the console has no sign-in time');
select pg_temp.run_as('MOD', 'select public.admin_session_start()');
select is(
  (pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') ->> 'last_sign_in_at')::timestamptz,
  (select max(a.at) from private.audit_log as a
   where a.action = 'console.session_start' and a.actor_id = pg_temp.uid('MOD')),
  'it is the time of the console.session_start row');
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'ADM') -> 'last_sign_in_at', 'null'::jsonb,
  'another member''s sign-in is not counted');

-- 3. MFA enrolled: a verified TOTP factor only.
delete from auth.mfa_factors where user_id = pg_temp.uid('MOD');
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'mfa_enrolled', 'false'::jsonb,
  'no factor: not enrolled');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values ('f0000000-0000-4000-8000-000000000041', pg_temp.uid('MOD'), 'CoUSJ console', 'totp', 'unverified', now(), now());
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'mfa_enrolled', 'false'::jsonb,
  'an unverified factor: not enrolled');
update auth.mfa_factors set status = 'verified' where id = 'f0000000-0000-4000-8000-000000000041';
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'mfa_enrolled', 'true'::jsonb,
  'a verified TOTP factor: enrolled');

-- A verified factor of another type is not enrolled TOTP (review round 1, low 1). Read on MOD: the caller
-- (ADM) needs its own authenticator to read the list.
delete from auth.mfa_factors where user_id = pg_temp.uid('MOD');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values ('f0000000-0000-4000-8000-000000000042', pg_temp.uid('MOD'), 'a phone factor', 'phone', 'verified', now(), now());
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'mfa_enrolled', 'false'::jsonb,
  'a verified factor that is not TOTP is not enrolled');
-- Only console.session_start counts as a console sign-in (review round 1, low 1).
select private.audit(
  pg_temp.uid('ADM'), 'role.bootstrap', 'user', pg_temp.uid('ADM')::text, '{"role": "admin"}', 'deployment bootstrap again');
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'ADM') -> 'last_sign_in_at', 'null'::jsonb,
  'another audit action by the member is not a console sign-in');

-- 4. A member with both roles is one row; a suspended staff member stays listed with the status.
select pg_temp.run_as('ADM', pg_temp.grant_sql('MOD', 'admin'));
select is(
  pg_temp.n_rows(pg_temp.run_as('ADM', 'select public.admin_list_staff()')), 2,
  'a second role adds no row');
select is(
  (select jsonb_agg(r ->> 'role') from jsonb_array_elements(coalesce(
     pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'MOD') -> 'roles', '[]')) as r),
  '["moderator", "admin"]'::jsonb, 'its roles are in the order they were granted');
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-SUS'), 'moderator', pg_temp.uid('ADM'), 'moderation duty, suspended later');
select is(
  pg_temp.rows_of(pg_temp.run_as('ADM', 'select public.admin_list_staff()'), 'U-SUS') ->> 'account_status', 'suspended',
  'a suspended staff member is listed, with the status');
select pg_temp.run_as('ADM', pg_temp.revoke_sql('MOD', 'admin'));

-- 5. The step-up reads wallet.step_up_max_age (BUILD-STEPS B41, carried from B01b): minutes, not a fixed 10.
select is(
  private.setting('wallet.step_up_max_age'), '10'::jsonb, 'the seeded window is 10 minutes');
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC', 'moderator')) ->> 'role', 'moderator',
  'at 10 minutes a fresh session may grant');
select pg_temp.run_as('ADM', pg_temp.revoke_sql('U-ACC', 'moderator'));
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC', 'moderator'), false, true) ->> 'message', 'reauth_required',
  'at 10 minutes a session signed in 11 minutes ago is refused');
-- The Done-when case: the setting at 5 minutes, a session signed in 6 minutes ago.
select pg_temp.set_window(5);
select pg_temp.sso_age('ADM', interval '6 minutes');
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC', 'moderator')) ->> 'message', 'reauth_required',
  'at 5 minutes a session signed in 6 minutes ago may not grant');
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC', 'moderator')) ->> 'state', 'PT401', 'refused as PT401');
select is(
  pg_temp.run_as('ADM', pg_temp.revoke_sql('MOD', 'moderator')) ->> 'message', 'reauth_required',
  'at 5 minutes a session signed in 6 minutes ago may not revoke');
select is(
  (select count(*) from public.user_roles as r where r.user_id = pg_temp.uid('U-ACC')), 0::bigint,
  'a refused grant gave no role');
select is(
  (select count(*) from public.user_roles as r where r.user_id = pg_temp.uid('MOD') and r.role = 'moderator'),
  1::bigint, 'a refused revoke removed no role');
select pg_temp.sso_age('ADM', interval '4 minutes');
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC', 'moderator')) ->> 'role', 'moderator',
  'at 5 minutes a session signed in 4 minutes ago may grant');
select is(
  pg_temp.run_as('ADM', pg_temp.revoke_sql('U-ACC', 'moderator')) ->> 'role', 'moderator',
  'and revoke');
-- A longer window lets the 11-minute session through: the setting is read, not a constant 10.
select pg_temp.set_window(20);
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC', 'moderator'), false, true) ->> 'role', 'moderator',
  'at 20 minutes a session signed in 11 minutes ago may grant');
select pg_temp.run_as('ADM', pg_temp.revoke_sql('U-ACC', 'moderator'), false, true);
select pg_temp.set_window(10);
select pg_temp.sso_age('ADM', interval '0 minutes');

-- 6. staff.admin_granted: every other admin hears of a new admin (06 §9.6, §12); a moderator grant tells no one.
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-DRV'), 'admin', pg_temp.uid('ADM'), 'second administrator, for the test');
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-SUS'), 'admin', pg_temp.uid('ADM'), 'an admin not in good standing');
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC', 'moderator')) ->> 'role', 'moderator', 'a moderator is granted');
select is(
  (select count(*) from public.notifications as n where n.type = 'staff.admin_granted'), 0::bigint,
  'granting a moderator notifies no admin');
select is(
  pg_temp.run_as('ADM', pg_temp.grant_sql('U-REQ', 'admin')) ->> 'role', 'admin', 'an admin is granted');
select is(
  (select array_agg(n.user_id order by n.user_id) from public.notifications as n where n.type = 'staff.admin_granted'),
  array[pg_temp.uid('U-DRV')],
  'the one other admin in good standing is notified, not the granter, not the new admin, not a suspended admin');
select is(
  (select n.ctx from public.notifications as n where n.type = 'staff.admin_granted'),
  jsonb_build_object('user_id', pg_temp.uid('U-REQ')),
  'the notification names the new admin by id only');
-- Revoked and granted again: a second event, since the first was a different grant.
select pg_temp.run_as('ADM', pg_temp.revoke_sql('U-REQ', 'admin'));
select is(
  (select count(*) from public.notifications as n where n.type = 'staff.admin_granted'), 1::bigint,
  'a revoke notifies no one');
select pg_temp.run_as('ADM', pg_temp.grant_sql('U-REQ', 'admin'));
select is(
  (select count(*) from public.notifications as n where n.type = 'staff.admin_granted'), 2::bigint,
  'a later grant of the same member is a new event');
select is(
  (select count(*) from private.audit_log as a where a.action = 'role.grant' and a.entity_id = pg_temp.uid('U-REQ')::text),
  2::bigint, 'each grant is still audited as role.grant');

select * from finish();
rollback;
