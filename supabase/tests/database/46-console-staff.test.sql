-- B19, the database part (design 06 §4.2, §4.5, §5.2, §10, §17; 08 §23 P1.3): private.require_staff (a live
-- staff role in good standing, and MFA: the JWT's aal is aal2 unless the database setting
-- app.staff_mfa_required is exactly 'off'), admin_whoami (any signed-in member, before MFA; audits
-- console.access_denied for a member who may not enter), admin_session_start (audited console.session_start),
-- and the MFA check that admin_grant_role and admin_revoke_role gain. Who may execute what is the generated
-- matrix (supabase/tests/rpc/); this file proves the behaviour. Fictitious personas only; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(61);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (aal2 for MOD and ADM by default, p_aal1 for a session before MFA): its
-- result as jsonb, or {state, message, hint} when it raises. The caller is the owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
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

-- private.require_staff is owner-only (a helper of SECURITY DEFINER RPCs): called as the owner with the
-- persona's claims, as such an RPC runs it.
create function pg_temp.staff(p_code text, p_role public.staff_role, p_aal1 boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    perform pg_catalog.set_config('role', 'postgres', true);
    v := to_jsonb(private.require_staff(p_role));
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_hint = pg_exception_hint;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.audits(p_action text, p_actor uuid) returns bigint
language sql as $$
  select count(*) from private.audit_log as a where a.action = p_action and a.actor_id = p_actor
$$;

-- 1. private.require_staff (06 §5.2)
select is(pg_temp.staff('U-UNR', 'moderator') ->> 'message', 'forbidden', 'a member is not staff');
select is(pg_temp.staff('U-UNR', 'moderator') ->> 'state', 'PT403', 'forbidden is PT403');
select is(pg_temp.staff('MOD', 'moderator'), to_jsonb(pg_temp.uid('MOD')), 'a moderator with MFA passes and gets its id');
select is(pg_temp.staff('MOD', 'admin') ->> 'message', 'forbidden', 'a moderator is not an admin');
select is(pg_temp.staff('ADM', 'moderator'), to_jsonb(pg_temp.uid('ADM')), 'admin implies moderator');
select is(pg_temp.staff('MOD', 'moderator', true) ->> 'message', 'mfa_required', 'aal1 is refused while MFA is required');
select is(pg_temp.staff('MOD', 'moderator', true) ->> 'hint', 'errors.mfa_required', 'mfa_required carries its i18n hint');
select is(pg_temp.staff('MOD', 'moderator', true) ->> 'state', 'PT403', 'mfa_required is PT403');
select is(pg_temp.staff('U-UNR', 'moderator', true) ->> 'message', 'forbidden', 'the role is checked before MFA');
select is(pg_temp.staff('anon', 'moderator') ->> 'message', 'forbidden', 'no caller is forbidden');
-- A suspended staff member loses every staff power (02 §5.2 has_role needs good standing).
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-SUS'), 'moderator', pg_temp.uid('ADM'), 'moderation duty, suspended later');
select is(pg_temp.staff('U-SUS', 'moderator') ->> 'message', 'forbidden', 'a suspended moderator is forbidden');
-- The setting off: aal1 passes; any other value keeps MFA on (fails closed).
select set_config('app.staff_mfa_required', 'off', true);
select is(pg_temp.staff('MOD', 'moderator', true), to_jsonb(pg_temp.uid('MOD')), 'with the setting off, aal1 passes');
select set_config('app.staff_mfa_required', 'OFF', true);
select is(pg_temp.staff('MOD', 'moderator', true) ->> 'message', 'mfa_required', 'only the exact value off turns MFA off');
select set_config('app.staff_mfa_required', '', true);
select is(pg_temp.staff('MOD', 'moderator', true) ->> 'message', 'mfa_required', 'an empty setting keeps MFA on');
select set_config('app.staff_mfa_required', 'on', true);

-- The SSO of the same session within 8 hours (08 §5, §13.1: private.assert_recent_sso(interval '8 hours')).
-- MOD's and ADM's fixture sessions have an SSO of now(); each case below moves it.
create function pg_temp.sso_age(p_code text, p_age interval) returns void
language sql as $$
  update private.session_sso as s set sso_at = now() - p_age
  from tests.personas as p where p.code = p_code and s.session_id = p.session_id
$$;
select pg_temp.sso_age('MOD', interval '7 hours 59 minutes');
select is(pg_temp.staff('MOD', 'moderator'), to_jsonb(pg_temp.uid('MOD')), 'an SSO 7 h 59 min old passes');
select pg_temp.sso_age('MOD', interval '8 hours');
select is(pg_temp.staff('MOD', 'moderator'), to_jsonb(pg_temp.uid('MOD')), 'an SSO exactly 8 hours old passes');
select pg_temp.sso_age('MOD', interval '8 hours 1 minute');
select is(pg_temp.staff('MOD', 'moderator') ->> 'message', 'reauth_required', 'an SSO 8 h 1 min old needs a new sign-in');
select is(pg_temp.staff('MOD', 'moderator') ->> 'state', 'PT401', 'reauth_required is PT401');
select is(pg_temp.staff('MOD', 'moderator') ->> 'hint', 'errors.reauth_required', 'reauth_required carries its i18n hint');
select pg_temp.sso_age('ADM', interval '9 hours');
select is(pg_temp.staff('ADM', 'admin') ->> 'message', 'reauth_required', 'an admin with a 9-hour-old SSO needs a new sign-in');
select is(
  pg_temp.run_as('ADM', 'select public.admin_list_staff()') ->> 'message', 'reauth_required',
  'a console RPC (admin_list_staff) refuses a 9-hour-old SSO');
select is(pg_temp.staff('MOD', 'admin') ->> 'message', 'forbidden', 'the role is checked before the SSO age');
select is(pg_temp.staff('MOD', 'moderator', true) ->> 'message', 'mfa_required', 'MFA is checked before the SSO age');
select set_config('app.staff_mfa_required', 'off', true);
select is(
  pg_temp.staff('MOD', 'moderator', true) ->> 'message', 'reauth_required', 'turning MFA off does not relax the SSO age');
select set_config('app.staff_mfa_required', 'on', true);
delete from private.session_sso as s using tests.personas as p where p.code = 'MOD' and s.session_id = p.session_id;
select is(pg_temp.staff('MOD', 'moderator') ->> 'message', 'reauth_required', 'a session with no SSO row needs a new sign-in');
select pg_temp.sso_age('ADM', interval '0 seconds');
insert into private.session_sso (session_id, user_id, sso_at)
select p.session_id, p.user_id, now() from tests.personas as p where p.code = 'MOD';

-- 2. admin_whoami (06 §4.2 step 4): any signed-in member, before MFA.
-- No authenticator yet: the fixtures' factor is taken away for this one read.
delete from auth.mfa_factors where user_id = pg_temp.uid('MOD');
select is(
  (pg_temp.run_as('MOD', 'select public.admin_whoami()', true) - 'environment' - 'flags'),
  jsonb_build_object(
    'user_id', pg_temp.uid('MOD'), 'display_name', 'Lina Fares', 'roles', jsonb_build_array('moderator'),
    'account_status', 'active', 'aal', 'aal1', 'mfa', jsonb_build_object('required', true, 'enrolled', false),
    'wallet_provider', 'mock'),
  'a moderator before MFA reads who they are, MFA required and not enrolled');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values ('f0000000-0000-4000-8000-000000000002', pg_temp.uid('MOD'), 'enrolled again', 'totp', 'verified', now(), now());
select is(pg_temp.audits('console.access_denied', pg_temp.uid('MOD')), 0::bigint, 'staff are not audited as denied');
select is(
  pg_temp.run_as('ADM', 'select public.admin_whoami()') -> 'roles', '["admin"]'::jsonb, 'an admin reads the admin role');
select is(pg_temp.run_as('ADM', 'select public.admin_whoami()') ->> 'aal', 'aal2', 'after MFA the session is aal2');
select is(
  pg_temp.run_as('ADM', 'select public.admin_whoami()') ->> 'environment',
  (select s.value #>> '{}' from public.app_settings as s where s.key = 'app.environment_label'),
  'the environment label comes from app.environment_label');
select is(
  jsonb_typeof(pg_temp.run_as('ADM', 'select public.admin_whoami()') -> 'flags'), 'object', 'flags is an object');
select is(
  pg_temp.run_as('ADM', 'select public.admin_whoami()') -> 'flags' -> 'live_location',
  to_jsonb(private.feature('live_location')),
  'a flag reads as features.<name>');
select ok(
  not exists (
    select 1 from jsonb_each(pg_temp.run_as('ADM', 'select public.admin_whoami()') -> 'flags') as f
    where jsonb_typeof(f.value) <> 'boolean'),
  'every flag is a boolean');
-- A member: no role, routed to /no-access, audited at most once per 10 minutes (06 §4.2 step 5, §4.6, §9.1).
select is(
  pg_temp.run_as('U-UNR', 'select public.admin_whoami()') -> 'roles', '[]'::jsonb, 'a member holds no role');
select is(pg_temp.audits('console.access_denied', pg_temp.uid('U-UNR')), 1::bigint, 'the member is audited as denied');
select is(
  pg_temp.run_as('U-UNR', 'select public.admin_whoami()') -> 'roles', '[]'::jsonb, 'a second call answers the same');
select is(
  pg_temp.audits('console.access_denied', pg_temp.uid('U-UNR')), 1::bigint,
  'a second call within 10 minutes writes no second row (review round 1)');
select is(
  (select a.entity || ':' || a.entity_id from private.audit_log as a
   where a.action = 'console.access_denied' and a.actor_id = pg_temp.uid('U-UNR')),
  'user:' || pg_temp.uid('U-UNR'),
  'the denied row names the member as its entity');
select is(
  (select a.diff from private.audit_log as a
   where a.action = 'console.access_denied' and a.actor_id = pg_temp.uid('U-UNR')),
  '{"cause": "not_staff"}'::jsonb,
  'the denied row says why: not staff');
-- A suspended staff member: roles held, but the account is not active (06 §4.6).
select is(
  pg_temp.run_as('U-SUS', 'select public.admin_whoami()') ->> 'account_status', 'suspended',
  'a suspended moderator reads the account status');
select is(
  (select a.diff from private.audit_log as a
   where a.action = 'console.access_denied' and a.actor_id = pg_temp.uid('U-SUS')),
  '{"cause": "account_inactive"}'::jsonb,
  'the suspended moderator is audited as denied: account inactive');
-- An admin-only member who is not in good standing (not onboarded): the admin role does not let them in
-- either (review round 1, finding 3).
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-NEW'), 'admin', pg_temp.uid('ADM'), 'administration duty, before onboarding');
select is(
  pg_temp.run_as('U-NEW', 'select public.admin_whoami()') -> 'roles', '["admin"]'::jsonb,
  'an admin who is not in good standing reads the role held');
select is(
  (select a.diff from private.audit_log as a
   where a.action = 'console.access_denied' and a.actor_id = pg_temp.uid('U-NEW')),
  '{"cause": "account_inactive"}'::jsonb,
  'that admin is audited as denied: account inactive');
select is(pg_temp.staff('U-NEW', 'admin') ->> 'message', 'forbidden', 'that admin holds no admin power');
-- A verified TOTP factor counts as enrolled; an unverified one does not.
delete from auth.mfa_factors where user_id = pg_temp.uid('MOD');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values ('f0000000-0000-4000-8000-000000000001', pg_temp.uid('MOD'), 'CoUSJ console', 'totp', 'unverified', now(), now());
select is(
  pg_temp.run_as('MOD', 'select public.admin_whoami()', true) -> 'mfa' -> 'enrolled', 'false'::jsonb,
  'an unverified factor is not enrolled');
update auth.mfa_factors set status = 'verified' where id = 'f0000000-0000-4000-8000-000000000001';
select is(
  pg_temp.run_as('MOD', 'select public.admin_whoami()', true) -> 'mfa' -> 'enrolled', 'true'::jsonb,
  'a verified TOTP factor is enrolled');
select set_config('app.staff_mfa_required', 'off', true);
select is(
  pg_temp.run_as('MOD', 'select public.admin_whoami()', true) -> 'mfa' -> 'required', 'false'::jsonb,
  'with the setting off, MFA is not required');
select set_config('app.staff_mfa_required', 'on', true);
-- It returns nothing about anyone else: exactly its keys.
select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.run_as('U-UNR', 'select public.admin_whoami()')) as k),
  array['aal', 'account_status', 'display_name', 'environment', 'flags', 'mfa', 'roles', 'user_id', 'wallet_provider'],
  'whoami returns exactly its keys');

-- 3. admin_session_start (06 §4.2 step 5)
select ok(
  (pg_temp.run_as('MOD', 'select public.admin_session_start()') ->> 'started_at')::timestamptz is not null,
  'a moderator with MFA starts a session');
select is(pg_temp.audits('console.session_start', pg_temp.uid('MOD')), 1::bigint, 'the session start is audited once');
select is(
  pg_temp.run_as('MOD', 'select public.admin_session_start()', true) ->> 'message', 'mfa_required',
  'before MFA the session does not start');
select is(pg_temp.audits('console.session_start', pg_temp.uid('MOD')), 1::bigint, 'a refused start writes no row');
select is(
  pg_temp.run_as('U-UNR', 'select public.admin_session_start()') ->> 'message', 'forbidden', 'a member cannot start one');
select is(
  pg_temp.run_as('U-SUS', 'select public.admin_session_start()') ->> 'message', 'forbidden',
  'a suspended moderator cannot start one');

-- 4. The role RPCs gain the MFA check (B09 left it for B19).
select is(
  pg_temp.run_as('ADM', format('select public.admin_grant_role(%L::uuid, %L, %L)',
    pg_temp.uid('U-UNR'), 'moderator', 'moderation duty for the demo'), true) ->> 'message',
  'mfa_required', 'granting a role needs MFA');
select is(
  pg_temp.run_as('ADM', format('select public.admin_revoke_role(%L::uuid, %L, %L)',
    pg_temp.uid('MOD'), 'moderator', 'moderation duty has ended'), true) ->> 'message',
  'mfa_required', 'revoking a role needs MFA');
select is(
  pg_temp.run_as('ADM', format('select public.admin_grant_role(%L::uuid, %L, %L)',
    pg_temp.uid('U-UNR'), 'moderator', 'moderation duty for the demo')) ->> 'role',
  'moderator', 'with MFA and a fresh SSO the grant still works');
select is(
  pg_temp.run_as('MOD', format('select public.admin_grant_role(%L::uuid, %L, %L)',
    pg_temp.uid('U-ACC'), 'moderator', 'moderation duty for the demo')) ->> 'message',
  'forbidden', 'a moderator still cannot grant');

-- 5. The catalogue knows both console actions (06 §17).
select ok(private.audit_catalogue() ? 'console.access_denied', 'console.access_denied is catalogued');
select ok(private.audit_catalogue() ? 'console.session_start', 'console.session_start is catalogued');
-- The catalogue is replaced whole by each migration that adds to it: every earlier entry must survive, unchanged
-- (main's list when B19 landed: #205's booking.create, B36's trip.edit and B39's report.create and
-- block.system_cancel included; rebuild on main, Thu 17 Dec 2026).
select ok(
  private.audit_catalogue() @> jsonb_build_object(
    'role.grant', jsonb_build_object('fields', jsonb_build_array('role'), 'reason', true),
    'role.revoke', jsonb_build_object('fields', jsonb_build_array('role'), 'reason', true),
    'role.bootstrap', jsonb_build_object('fields', jsonb_build_array('role'), 'reason', true),
    'consent.grant', jsonb_build_object('fields', jsonb_build_array('purpose'), 'reason', false),
    'consent.withdraw', jsonb_build_object('fields', jsonb_build_array('purpose'), 'reason', false),
    'trip.publish', jsonb_build_object('fields', jsonb_build_array('campus_id', 'direction'), 'reason', false),
    'trip.edit', jsonb_build_object('fields', jsonb_build_array('edit_seq', 'changed'), 'reason', false),
    'booking.create', jsonb_build_object('fields', jsonb_build_array('trip_id'), 'reason', false),
    'report.create', jsonb_build_object('fields', jsonb_build_array('target_kind'), 'reason', false),
    'block.system_cancel', jsonb_build_object('fields', jsonb_build_array('trip_id', 'booking_id'), 'reason', false)
  ),
  'every entry catalogued before B19 survives unchanged'
);

select * from finish();
rollback;
