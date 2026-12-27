-- B09, P1-DB-2 (design 02 §6.1, §5.2, §5.3; 03 §1.2, §4.9; 06 §5.3, §5.7; 08 §5.9, §23 P1.3): the identity
-- tables faculties, profiles, profile_private, private.identity_links, private.session_sso and user_roles
-- (RLS, policies, column grants); private.has_role, private.in_ride_context with its "self" branch only,
-- private.assert_recent_sso, private.subject_hash; admin_grant_role / admin_revoke_role (admin, step-up,
-- reason, audited, last-admin guard); private.bootstrap_admin; PT-BFLA-01 (a member grants itself a role).
-- Hand-written until B10 generates these rows from security/rls-matrix.yaml and rpc-matrix.yaml. Rolled back.
begin;
select plan(167);

-- Fictitious members (02 §14.2): .test domains, the realm's fake tenant, fixed ids.
create function pg_temp.member(
  p_id uuid,
  p_n int,
  p_status public.account_status default 'active',
  p_onboarded boolean default true
) returns void
language sql
as $$
  insert into auth.users (id, email, raw_app_meta_data)
  values (p_id, 'member' || p_n || '@net.demo.usj.test', '{"provider": "keycloak"}');
  insert into public.profiles (id, first_name, last_name, badge) values (p_id, 'Member', 'Number' || p_n, 'student');
  insert into public.profile_private (user_id, account_status, suspended_until, onboarded_at, badge_source)
  values (
    p_id,
    p_status,
    case when p_status = 'suspended' then now() + interval '7 days' end,
    case when p_onboarded then now() end,
    'idp_role'
  );
  insert into private.identity_links (user_id, provider, issuer, tid, oid, email)
  values (
    p_id,
    'keycloak',
    'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev',
    '11111111-1111-4111-8111-111111111111',
    ('0d090000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid,
    'member' || p_n || '@net.demo.usj.test'
  );
$$;

-- Acts as a signed-in member with the given session (the claims PostgREST sets from the JWT). The session has
-- passed MFA (aal2): since B19 the role RPCs check it through private.require_staff, and
-- 46-console-staff.test.sql proves the aal1 refusal.
create function pg_temp.as_member(p_id uuid, p_session uuid default null) returns void
language sql
as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'session_id', p_session, 'aal', 'aal2')::text,
    true
  );
  select set_config('role', 'authenticated', true);
$$;

-- The SQLSTATE, message and detail a statement raises (run as the owner: the claims stay set, so auth.uid() holds).
create function pg_temp.error_of(p_sql text) returns text
language plpgsql
as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  execute p_sql;
  return 'no error';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  return v_state || '|' || v_message || '|' || v_detail;
end;
$$;

-- ADM (admin), ADM2 (a second admin, added later), MOD (moderator), U1 and U2 (members), SUS (suspended),
-- NEW (signed in once, not onboarded), DEL (deleting), SADM (a suspended admin).
select pg_temp.member('b0900000-0000-4000-8000-000000000001', 1);
select pg_temp.member('b0900000-0000-4000-8000-000000000002', 2);
select pg_temp.member('b0900000-0000-4000-8000-000000000003', 3);
select pg_temp.member('b0900000-0000-4000-8000-000000000004', 4);
select pg_temp.member('b0900000-0000-4000-8000-000000000005', 5, 'suspended');
select pg_temp.member('b0900000-0000-4000-8000-000000000006', 6, 'active', false);
select pg_temp.member('b0900000-0000-4000-8000-000000000007', 7, 'deleting');
select pg_temp.member('b0900000-0000-4000-8000-000000000008', 8, 'suspended');
select pg_temp.member('b0900000-0000-4000-8000-000000000009', 9);
insert into public.user_roles (user_id, role, granted_by, reason) values
  ('b0900000-0000-4000-8000-000000000001', 'admin', null, 'deployment bootstrap'),
  ('b0900000-0000-4000-8000-000000000002', 'moderator', 'b0900000-0000-4000-8000-000000000001', 'moderation duty for the demo'),
  ('b0900000-0000-4000-8000-000000000008', 'admin', null, 'deployment bootstrap'),
  ('b0900000-0000-4000-8000-000000000006', 'admin', null, 'deployment bootstrap');
-- ADM's current session, with a fresh SSO (08 §5.9); MOD's too.
insert into private.session_sso (session_id, user_id, sso_at) values
  ('5e090000-0000-4000-8000-000000000001', 'b0900000-0000-4000-8000-000000000001', now()),
  ('5e090000-0000-4000-8000-000000000011', 'b0900000-0000-4000-8000-000000000001', now() - interval '11 minutes'),
  ('5e090000-0000-4000-8000-000000000002', 'b0900000-0000-4000-8000-000000000002', now());
-- Those sessions stand in GoTrue's table and both staff have a verified authenticator: the guard reads both.
insert into auth.sessions (id, user_id)
select s.session_id, s.user_id from private.session_sso as s where s.session_id::text like '5e090000-%';
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
select gen_random_uuid(), ('b0900000-0000-4000-8000-00000000000' || n)::uuid, 'CoUSJ console', 'totp', 'verified', now(), now()
from unnest(array[1, 2]) as n;
-- This file owns its faculty list: the reference rows (B23's migration) go first, in this transaction.
delete from public.faculties;
insert into public.faculties (code, name, kind, sort) values ('FTEST', 'Faculty of Testing', 'faculty', 1);

-- Structure: the six tables, RLS on every one, the policies, the keys.
select has_table('public', 'faculties', 'faculties exists');
select has_table('public', 'profiles', 'profiles exists');
select has_table('public', 'profile_private', 'profile_private exists');
select has_table('private', 'identity_links', 'private.identity_links exists');
select has_table('private', 'session_sso', 'private.session_sso exists');
select has_table('public', 'user_roles', 'user_roles exists');
select ok(
  (select bool_and(c.relrowsecurity) from pg_catalog.pg_class as c
   where c.oid in ('public.faculties'::regclass, 'public.profiles'::regclass, 'public.profile_private'::regclass,
     'private.identity_links'::regclass, 'private.session_sso'::regclass, 'public.user_roles'::regclass)),
  'RLS is enabled on the six identity tables (DM-1)'
);
select policies_are('public', 'faculties', array['faculties_select'], 'faculties: one select policy');
select policies_are('public', 'profiles', array['profiles_select'], 'profiles: one select policy');
select policies_are('public', 'profile_private', array['profile_private_select'], 'profile_private: one select policy');
select policies_are('public', 'user_roles', array['user_roles_select'], 'user_roles: one select policy');
select is((select count(*)::int from pg_catalog.pg_policies where schemaname = 'private' and tablename in ('identity_links', 'session_sso')), 0, 'identity_links and session_sso have no policy');
select col_is_pk('public', 'user_roles', array['user_id', 'role'], 'user_roles is keyed on (user_id, role)');
select col_is_pk('private', 'session_sso', 'session_id', 'session_sso is keyed on the session');
select ok(
  exists (select 1 from pg_catalog.pg_constraint where conrelid = 'private.identity_links'::regclass and contype = 'u'
          and pg_catalog.pg_get_constraintdef(oid) = 'UNIQUE (tid, oid)'),
  'identity_links: unique (tid, oid), the identity key (08 §5.6)'
);
select fk_ok('public', 'profiles', 'id', 'auth', 'users', 'id', 'profiles.id references auth.users');
select fk_ok('public', 'profiles', 'faculty_code', 'public', 'faculties', 'code', 'profiles.faculty_code references faculties');
select fk_ok('public', 'app_settings', 'updated_by', 'public', 'profiles', 'id', 'app_settings.updated_by references profiles (P1-DB-2)');
select has_index('public', 'profile_private', 'profile_private_status_idx', 'profile_private: the not-active index');
select has_index('private', 'session_sso', 'session_sso_user_idx', 'session_sso: the user index');
-- 08 §20 collection limited to what is needed (RCM S-06): neither was ever read. The domain is derived from the
-- e-mail when a rule needs it, and profiles.created_at holds the moment of the first sign-in.
select hasnt_column('private', 'identity_links', 'email_domain', 'identity_links keeps no copy of the e-mail domain');
select hasnt_column('private', 'identity_links', 'first_seen_at', 'identity_links keeps no second first sign-in time');

-- Constraints: clean text, the locale list, the suspension rule, the provider list, the e-mail shape.
select throws_ok($$insert into public.faculties (code, name, kind) values ('bad code', 'X', 'faculty')$$, '23514', null, 'a faculty code outside ^[A-Z0-9_]{2,16}$ is refused');
select throws_ok($$update public.profiles set first_name = repeat('a', 61) where id = 'b0900000-0000-4000-8000-000000000003'$$, '23514', null, 'a first name over 60 characters is refused');
select throws_ok($$update public.profiles set last_name = E'Bad\tName' where id = 'b0900000-0000-4000-8000-000000000003'$$, '23514', null, 'a control character in a name is refused');
select throws_ok($$update public.profile_private set locale = 'de' where user_id = 'b0900000-0000-4000-8000-000000000003'$$, '23514', null, 'a locale outside en, fr, ar is refused');
select throws_ok($$update public.profile_private set suspended_until = now() where user_id = 'b0900000-0000-4000-8000-000000000003'$$, '23514', null, 'suspended_until is set only for a suspension');
select throws_ok($$update private.identity_links set provider = 'google' where user_id = 'b0900000-0000-4000-8000-000000000003'$$, '23514', null, 'identity_links.provider is azure or keycloak');
select throws_ok($$update private.identity_links set email = 'not-an-email' where user_id = 'b0900000-0000-4000-8000-000000000003'$$, '23514', null, 'identity_links.email has the shape x@y');
select throws_ok($$insert into public.user_roles (user_id, role, reason) values ('b0900000-0000-4000-8000-000000000003', 'moderator', '')$$, '23514', null, 'a role needs a reason');
select throws_ok(
  $$insert into private.identity_links (user_id, provider, issuer, tid, oid, email) values ('b0900000-0000-4000-8000-000000000009', 'keycloak', 'x', '11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000003', 'a@b.test')$$,
  '23505', null, 'one (tid, oid) links one account only'
);
select is((select status_changed_at is not null and created_at is not null from public.profile_private where user_id = 'b0900000-0000-4000-8000-000000000003'), true, 'profile_private has its time stamps');
select is((select locale || '/' || accept_invites::text from public.profile_private where user_id = 'b0900000-0000-4000-8000-000000000003'), 'en/true', 'profile_private defaults: English, invites on');

-- Grants (02 §6.1): column lists only, never badge, badge_source or the user_roles audit fields; no client
-- write anywhere; nothing for anon; nothing at all on the two private tables.
select ok(has_column_privilege('authenticated', 'public.profiles', c, 'select'), 'authenticated may select profiles.' || c)
  from unnest(array['id', 'first_name', 'last_name', 'faculty_code', 'is_demo']) as c;
select ok(not has_column_privilege('authenticated', 'public.profiles', 'badge', 'select'), 'profiles.badge is never granted to members (S0-19, S0-37)');
select ok(not has_column_privilege('authenticated', 'public.profile_private', 'badge_source', 'select'), 'profile_private.badge_source is never granted to members');
select ok(has_column_privilege('authenticated', 'public.profile_private', 'account_status', 'select'), 'members may select their own account_status');
select ok(has_column_privilege('authenticated', 'public.user_roles', c, 'select'), 'authenticated may select user_roles.' || c)
  from unnest(array['user_id', 'role', 'granted_at']) as c;
select ok(not has_column_privilege('authenticated', 'public.user_roles', c, 'select'), 'user_roles.' || c || ' is not granted')
  from unnest(array['granted_by', 'reason']) as c;
select ok(has_table_privilege('authenticated', 'public.faculties', 'select'), 'authenticated may select faculties');
select ok(not has_table_privilege(r, t, 'insert, update, delete, truncate'), r || ' may not write ' || t)
  from unnest(array['anon', 'authenticated']) as r,
       unnest(array['public.faculties', 'public.profiles', 'public.profile_private', 'public.user_roles']) as t;
select ok(
  not has_table_privilege('anon', t, 'select') and not has_any_column_privilege('anon', t, 'select'),
  'anon may not read ' || t || ' (DM-2)'
) from unnest(array['public.faculties', 'public.profiles', 'public.profile_private', 'public.user_roles']) as t;
select ok(
  not has_table_privilege(r, t, 'select, insert, update, delete, truncate') and not has_any_column_privilege(r, t, 'select'),
  r || ' has no privilege on ' || t
) from unnest(array['anon', 'authenticated', 'service_role']) as r,
       unnest(array['private.identity_links', 'private.session_sso']) as t;

-- Function security (03 §1.1, 02 §5.1): definer, empty search path; client RPCs for authenticated only;
-- the RLS helper for authenticated; internal helpers and the hooks for no client role.
select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_catalog.pg_proc as p
   where p.oid in ('public.admin_grant_role(uuid, public.staff_role, text)'::regprocedure,
     'public.admin_revoke_role(uuid, public.staff_role, text)'::regprocedure,
     'private.has_role(uuid, public.staff_role)'::regprocedure,
     'private.is_active_member(uuid)'::regprocedure,
     'private.in_ride_context(uuid, uuid)'::regprocedure,
     'private.rls_in_ride_context(uuid)'::regprocedure,
     'private.assert_recent_sso(interval)'::regprocedure,
     'private.subject_hash(uuid, uuid)'::regprocedure,
     'private.bootstrap_admin(uuid, uuid)'::regprocedure,
     'private.hook_before_user_created(jsonb)'::regprocedure,
     'private.hook_custom_access_token(jsonb)'::regprocedure)),
  'every B09 function is SECURITY DEFINER with search_path = '''''
);
select ok(has_function_privilege('authenticated', f, 'execute'), 'authenticated may call ' || f)
  from unnest(array['public.admin_grant_role(uuid, public.staff_role, text)', 'public.admin_revoke_role(uuid, public.staff_role, text)', 'private.rls_in_ride_context(uuid)']) as f;
select ok(not has_function_privilege('anon', f, 'execute'), 'anon may not call ' || f)
  from unnest(array['public.admin_grant_role(uuid, public.staff_role, text)', 'public.admin_revoke_role(uuid, public.staff_role, text)', 'private.rls_in_ride_context(uuid)']) as f;
select ok(not has_function_privilege(r, f, 'execute'), r || ' may not call ' || f)
  from unnest(array['anon', 'authenticated', 'service_role']) as r,
       unnest(array['private.has_role(uuid, public.staff_role)', 'private.is_active_member(uuid)', 'private.in_ride_context(uuid, uuid)',
         'private.assert_recent_sso(interval)', 'private.subject_hash(uuid, uuid)', 'private.bootstrap_admin(uuid, uuid)']) as f;

-- private.has_role (02 §5.2): live, admin implies moderator, only while the member is active.
select ok(private.has_role('b0900000-0000-4000-8000-000000000001', 'admin'), 'an admin has admin');
select ok(private.has_role('b0900000-0000-4000-8000-000000000001', 'moderator'), 'admin implies moderator');
select ok(private.has_role('b0900000-0000-4000-8000-000000000002', 'moderator'), 'a moderator has moderator');
select ok(not private.has_role('b0900000-0000-4000-8000-000000000002', 'admin'), 'a moderator is not an admin');
select ok(not private.has_role('b0900000-0000-4000-8000-000000000003', 'moderator'), 'a member has no role');
select ok(not private.has_role('b0900000-0000-4000-8000-000000000008', 'admin'), 'a suspended admin has no role (ASVS 8.3.2)');
select ok(not private.has_role('b0900000-0000-4000-8000-000000000006', 'admin'), 'an admin who is not onboarded has no role');
select ok(not private.has_role(null, 'moderator'), 'no user, no role');

-- private.in_ride_context with the "self" branch only (BUILD-STEPS §0; B31, B33, B35 add the others).
select ok(private.in_ride_context('b0900000-0000-4000-8000-000000000003', 'b0900000-0000-4000-8000-000000000003'), 'a member is in their own ride context');
select ok(not private.in_ride_context('b0900000-0000-4000-8000-000000000003', 'b0900000-0000-4000-8000-000000000004'), 'two members with no link are not');
select ok(not private.in_ride_context(null, 'b0900000-0000-4000-8000-000000000004'), 'no viewer, no context');

-- Reads as members (02 §6.1): my own rows only; no directory; the badge is denied.
select pg_temp.as_member('b0900000-0000-4000-8000-000000000003');
select ok(private.rls_in_ride_context('b0900000-0000-4000-8000-000000000003'), 'rls_in_ride_context binds the viewer to auth.uid()');
select ok(not private.rls_in_ride_context('b0900000-0000-4000-8000-000000000004'), 'rls_in_ride_context: another member is outside my context');
select results_eq($$select id from public.profiles$$, array['b0900000-0000-4000-8000-000000000003'::uuid], 'U1 reads only their own profile (DM-5)');
select results_eq($$select user_id from public.profile_private$$, array['b0900000-0000-4000-8000-000000000003'::uuid], 'U1 reads only their own profile_private');
select is_empty($$select 1 from public.user_roles$$, 'U1 holds no role and sees no one else''s');
select throws_ok($$select badge from public.profiles$$, '42501', null, 'U1 cannot read profiles.badge');
select throws_ok($$select badge_source from public.profile_private$$, '42501', null, 'U1 cannot read badge_source');
select throws_ok($$select 1 from private.identity_links$$, '42501', null, 'U1 cannot read identity_links');
select throws_ok($$select 1 from private.session_sso$$, '42501', null, 'U1 cannot read session_sso');
select results_eq($$select code from public.faculties$$, array['FTEST'], 'members read the faculty list (the picker)');
select throws_ok($$update public.profiles set first_name = 'Changed' where id = 'b0900000-0000-4000-8000-000000000003'$$, '42501', null, 'U1 cannot edit their name (read-only, from the IdP)');
select throws_ok($$update public.profile_private set account_status = 'active' where user_id = 'b0900000-0000-4000-8000-000000000003'$$, '42501', null, 'U1 cannot change their account status');
-- PT-BFLA-01 (08 §25): a member grants itself a role, directly or through the RPC.
select throws_ok($$insert into public.user_roles (user_id, role, reason) values ('b0900000-0000-4000-8000-000000000003', 'admin', 'self escalation attempt')$$, '42501', null, 'PT-BFLA-01: no direct insert into user_roles');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'admin', 'self escalation attempt')$$, 'PT403', 'forbidden', 'PT-BFLA-01: a member cannot grant itself admin');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000001', 'admin', 'hostile revoke attempt')$$, 'PT403', 'forbidden', 'a member cannot revoke a role');
reset role;
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000001');
select results_eq($$select role::text from public.user_roles$$, array['admin'], 'ADM sees their own role row only (DM-9)');
select results_eq($$select id from public.profiles$$, array['b0900000-0000-4000-8000-000000000001'::uuid], 'staff read no other profile directly (DM-9)');
reset role;
select pg_temp.as_member('b0900000-0000-4000-8000-000000000002', '5e090000-0000-4000-8000-000000000002');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'moderator', 'a moderator tries to grant')$$, 'PT403', 'forbidden', 'a moderator cannot grant a role (06 §9.6)');
reset role;
set local role anon;
select throws_ok($$select 1 from public.profiles$$, '42501', null, 'anon cannot read profiles');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'moderator', 'anonymous attempt')$$, '42501', null, 'anon cannot call admin_grant_role');
reset role;

-- private.assert_recent_sso (08 §5.9): the caller's own session, within the window.
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000001');
reset role;
select lives_ok($$select private.assert_recent_sso(interval '10 minutes')$$, 'a fresh SSO in this session passes the step-up');
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000011');
reset role;
select throws_ok($$select private.assert_recent_sso(interval '10 minutes')$$, 'PT401', 'reauth_required', 'an SSO 11 minutes old fails a 10-minute step-up');
select pg_temp.as_member('b0900000-0000-4000-8000-000000000003', '5e090000-0000-4000-8000-000000000001');
reset role;
select throws_ok($$select private.assert_recent_sso(interval '10 minutes')$$, 'PT401', 'reauth_required', 'another member''s session does not count (bound to user and session)');
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-0000000000ff');
reset role;
select throws_ok($$select private.assert_recent_sso(interval '10 minutes')$$, 'PT401', 'reauth_required', 'a session with no SSO row fails');
select set_config('request.jwt.claims', '{"sub": "b0900000-0000-4000-8000-000000000001", "session_id": "not-a-uuid"}', true);
select throws_ok($$select private.assert_recent_sso(interval '10 minutes')$$, 'PT401', 'reauth_required', 'a malformed session id fails closed');

-- admin_grant_role (03 §4.9, 06 §5.3, §9.6): admin, step-up, reason, not self, an active target, audited.
-- The reason helper has the design's name (06 §5.2, §11; 00 index), so later console RPCs reuse it.
select has_function('private', 'require_reason', array['text'], 'private.require_reason(text) is the reason helper (06 §5.2)');
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000011');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'moderator', 'moderation duty for the demo')$$, 'PT401', 'reauth_required', 'grant needs a fresh SSO (step-up, 08 §5.9)');
reset role;
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000001');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'moderator', '  short  ')$$, 'PT400', 'reason_required', 'a reason under 10 characters is refused');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'moderator', null)$$, 'PT400', 'reason_required', 'a missing reason is refused');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', null, 'moderation duty for the demo')$$, 'PT400', 'invalid_input', 'grant: a missing role is invalid_input, not a raw 23502 (B09 review round 2, F2)');
reset role;
select is(
  pg_temp.error_of($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', null, 'moderation duty for the demo')$$),
  'PT400|invalid_input|{"field" : "role", "rule" : "required"}',
  'grant: the missing role names the field and the rule (03 §1.3)'
);
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000001');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000001', 'moderator', 'granting myself a role')$$, 'PT403', 'self_action_forbidden', 'an admin cannot grant themselves a role');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000005', 'moderator', 'moderation duty for the demo')$$, 'PT409', 'target_not_active', 'a suspended member gets no role');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000007', 'moderator', 'moderation duty for the demo')$$, 'PT409', 'target_not_active', 'a deleting member gets no role');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-0000000000aa', 'moderator', 'moderation duty for the demo')$$, 'PT404', 'not_found', 'an unknown member is not found');
select is(
  (public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'moderator', '  moderation duty for the demo  ')) ->> 'role',
  'moderator',
  'ADM grants U1 moderator'
);
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000003', 'moderator', 'moderation duty again')$$, 'PT409', 'already_has_role', 'a second grant of the same role is refused');
reset role;
select is(
  (select granted_by::text || '/' || reason from public.user_roles where user_id = 'b0900000-0000-4000-8000-000000000003' and role = 'moderator'),
  'b0900000-0000-4000-8000-000000000001/moderation duty for the demo',
  'the grant stores the granting admin and the trimmed reason'
);
select ok(private.has_role('b0900000-0000-4000-8000-000000000003', 'moderator'), 'the new moderator has the role at once (live lookup)');
select is(
  (select row(a.actor_id::text, a.actor_kind::text, a.entity, a.entity_id, a.diff::text, a.reason)::text from private.audit_log as a where a.action = 'role.grant' and a.entity_id = 'b0900000-0000-4000-8000-000000000003'),
  row('b0900000-0000-4000-8000-000000000001', 'admin', 'user', 'b0900000-0000-4000-8000-000000000003', '{"role": "moderator"}', 'moderation duty for the demo')::text,
  'the grant writes one role.grant audit row, actor kind admin (B03c: private.audit reads user_roles now)'
);

-- admin_revoke_role: the same checks, the role must be held, the last admin stays.
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000011');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000003', 'moderator', 'moderation duty is over')$$, 'PT401', 'reauth_required', 'revoke needs a fresh SSO');
reset role;
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000001');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000003', 'moderator', 'short')$$, 'PT400', 'reason_required', 'revoke needs a reason');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000003', null, 'moderation duty is over')$$, 'PT400', 'invalid_input', 'revoke: a missing role is invalid_input (B09 review round 2, F2)');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000004', 'moderator', 'U2 holds no such role')$$, 'PT409', 'invalid_state', 'revoking a role that is not held is refused');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000001', 'admin', 'the only admin steps down')$$, 'PT409', 'last_admin', 'the only active admin cannot be revoked (06 §5.3)');
select is(
  (public.admin_revoke_role('b0900000-0000-4000-8000-000000000003', 'moderator', 'moderation duty is over')) ->> 'role',
  'moderator',
  'ADM revokes U1''s moderator role'
);
reset role;
select ok(not private.has_role('b0900000-0000-4000-8000-000000000003', 'moderator'), 'the revoked moderator loses the role at once');
select is((select count(*)::int from private.audit_log where action = 'role.revoke' and entity_id = 'b0900000-0000-4000-8000-000000000003' and reason = 'moderation duty is over'), 1, 'the revoke writes one role.revoke audit row');
-- With a second active admin, an admin still cannot act on their own account.
insert into public.user_roles (user_id, role, reason) values ('b0900000-0000-4000-8000-000000000009', 'admin', 'second admin for the test');
select pg_temp.as_member('b0900000-0000-4000-8000-000000000001', '5e090000-0000-4000-8000-000000000001');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000001', 'admin', 'stepping down myself')$$, 'PT403', 'self_action_forbidden', 'an admin cannot revoke their own role');
select is((public.admin_revoke_role('b0900000-0000-4000-8000-000000000009', 'admin', 'second admin no longer needed')) ->> 'role', 'admin', 'an admin revokes another admin while one active admin remains');
reset role;
-- U-SUS and U-NEW (rpc-matrix): an admin row is not enough. A suspended admin (SADM) and an admin who is not
-- onboarded are forbidden at both RPCs, even with a fresh SSO in their session (B09 review round 1).
insert into private.session_sso (session_id, user_id, sso_at) values
  ('5e090000-0000-4000-8000-000000000008', 'b0900000-0000-4000-8000-000000000008', now()),
  ('5e090000-0000-4000-8000-000000000006', 'b0900000-0000-4000-8000-000000000006', now());
insert into auth.sessions (id, user_id) values
  ('5e090000-0000-4000-8000-000000000008', 'b0900000-0000-4000-8000-000000000008'),
  ('5e090000-0000-4000-8000-000000000006', 'b0900000-0000-4000-8000-000000000006');
select pg_temp.as_member('b0900000-0000-4000-8000-000000000008', '5e090000-0000-4000-8000-000000000008');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000009', 'moderator', 'a suspended admin tries to grant')$$, 'PT403', 'forbidden', 'U-SUS: a suspended admin cannot grant a role');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000001', 'admin', 'a suspended admin tries to revoke')$$, 'PT403', 'forbidden', 'U-SUS: a suspended admin cannot revoke a role');
reset role;
select pg_temp.as_member('b0900000-0000-4000-8000-000000000006', '5e090000-0000-4000-8000-000000000006');
select throws_ok($$select public.admin_grant_role('b0900000-0000-4000-8000-000000000009', 'moderator', 'a new admin tries to grant')$$, 'PT403', 'forbidden', 'U-NEW: an admin not onboarded cannot grant a role');
select throws_ok($$select public.admin_revoke_role('b0900000-0000-4000-8000-000000000001', 'admin', 'a new admin tries to revoke')$$, 'PT403', 'forbidden', 'U-NEW: an admin not onboarded cannot revoke a role');
reset role;

-- private.bootstrap_admin (06 §5.7): by tid + oid only, an existing active account, audited as the system.
select throws_ok($$select private.bootstrap_admin('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-0000000000aa')$$, 'PT404', 'not_found', 'bootstrap refuses an unknown tid + oid (the person has not signed in)');
select throws_ok($$select private.bootstrap_admin('22222222-2222-4222-8222-222222222222', '0d090000-0000-4000-8000-000000000004')$$, 'PT404', 'not_found', 'bootstrap refuses the right oid in another tenant');
select throws_ok($$select private.bootstrap_admin('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000005')$$, 'PT409', 'target_not_active', 'bootstrap refuses a suspended account');
select throws_ok($$select private.bootstrap_admin('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000001')$$, 'PT409', 'already_has_role', 'bootstrap refuses an account that is already admin');
select is(
  private.bootstrap_admin('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000004'),
  'b0900000-0000-4000-8000-000000000004'::uuid,
  'bootstrap makes U2 an admin and returns the account id'
);
select is(
  (select row(r.granted_by::text, r.reason)::text from public.user_roles as r where r.user_id = 'b0900000-0000-4000-8000-000000000004' and r.role = 'admin'),
  row(null::text, 'deployment bootstrap')::text,
  'the bootstrap role has no granting admin and the reason "deployment bootstrap"'
);
select is(
  (select row(a.actor_id::text, a.actor_kind::text, a.diff::text, a.reason)::text from private.audit_log as a where a.action = 'role.bootstrap' and a.entity_id = 'b0900000-0000-4000-8000-000000000004'),
  row(null::text, 'system', '{"role": "admin"}', 'deployment bootstrap')::text,
  'the bootstrap writes one role.bootstrap audit row with a null actor'
);
select is((select count(*)::int from private.verify_audit_chain()), 0, 'the audit chain still verifies');

-- private.subject_hash (02 §6.1.11, 08 §13.3): HMAC-SHA256(ban_hash_key, tid ':' oid), the key from Vault.
select throws_ok($$select private.subject_hash('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000001')$$, 'PT500', 'ban_hash_key_missing', 'without the Vault key the hash fails closed');
select vault.create_secret('fictitious-test-key-b09', 'ban_hash_key', 'B09 pgTAP only; rolled back');
select is(
  private.subject_hash('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000001'),
  extensions.hmac('11111111-1111-4111-8111-111111111111:0d090000-0000-4000-8000-000000000001', 'fictitious-test-key-b09', 'sha256'),
  'subject_hash is HMAC-SHA256 of tid:oid under ban_hash_key'
);
select isnt(
  private.subject_hash('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000001'),
  private.subject_hash('11111111-1111-4111-8111-111111111111', '0d090000-0000-4000-8000-000000000002'),
  'two identities give two hashes'
);

-- Cascade: deleting the auth user removes the profile, its private row, link, roles and SSO rows.
delete from auth.users where id = 'b0900000-0000-4000-8000-000000000002';
select is(
  (select count(*)::int from public.profiles where id = 'b0900000-0000-4000-8000-000000000002')
  + (select count(*)::int from public.profile_private where user_id = 'b0900000-0000-4000-8000-000000000002')
  + (select count(*)::int from private.identity_links where user_id = 'b0900000-0000-4000-8000-000000000002')
  + (select count(*)::int from public.user_roles where user_id = 'b0900000-0000-4000-8000-000000000002')
  + (select count(*)::int from private.session_sso where user_id = 'b0900000-0000-4000-8000-000000000002'),
  0,
  'deleting the auth user cascades to every identity row (02 §3)'
);

select * from finish();
rollback;
