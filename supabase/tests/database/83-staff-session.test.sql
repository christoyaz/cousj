-- The staff guard and the step-up read what still stands, not only what the token says (06 §4.2 step 6, §4.4; 08 §5.9).
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false) returns text language plpgsql as $$
declare v_message text := 'passed';
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    execute p_sql;
  exception when others then v_message := sqlerrm;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v_message;
end $$;
create function pg_temp.grant_sql(p_code text) returns text language sql as $$
  select format('select public.admin_grant_role(%L, ''moderator'', ''a reason long enough'')', user_id) from tests.personas where code = p_code
$$;

-- ADM and MOD are signed in for real: a live auth.sessions row at aal2 and a verified factor.
insert into auth.users (id) select user_id from tests.personas where code in ('ADM', 'MOD') on conflict do nothing;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
select gen_random_uuid(), user_id, 'CoUSJ console', 'totp', 'verified', now(), now() from tests.personas where code in ('ADM', 'MOD');
insert into auth.sessions (id, user_id, created_at, updated_at, aal)
select session_id, user_id, now(), now(), 'aal2' from tests.personas where code in ('ADM', 'MOD') on conflict (id) do nothing;

select is(pg_temp.run_as('ADM', 'select public.admin_list_audit()'), 'passed', 'control: a live aal2 session with a factor reads the audit log');
select is(pg_temp.run_as('ADM', 'select public.admin_list_audit()', true), 'mfa_required', 'control: aal1 is refused');

-- RB-MFA-RESET: the factor is deleted (a lost or stolen authenticator).
delete from auth.mfa_factors where user_id = (select user_id from tests.personas where code = 'ADM');
select is(pg_temp.run_as('ADM', 'select public.admin_whoami()'), 'passed', 'whoami still answers');
select is(pg_temp.run_as('ADM', 'select public.admin_session_start()'), 'mfa_required', 'F1: no new staff session after the factor is removed');
select is(pg_temp.run_as('ADM', 'select public.admin_list_audit()'), 'mfa_required', 'F1: no audit log after the factor is removed');
select is(pg_temp.run_as('ADM', pg_temp.grant_sql('U-ACC')), 'mfa_required', 'F1: no role granted after the factor is removed');

-- Sign out: GoTrue deletes the auth.sessions row; the factor is still there.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
select gen_random_uuid(), user_id, 'CoUSJ console', 'totp', 'verified', now(), now() from tests.personas where code = 'ADM';
select is(pg_temp.run_as('MOD', 'select public.admin_overview()'), 'passed', 'control: MOD works before the sign-out');
delete from auth.sessions where user_id in (select user_id from tests.personas where code in ('ADM', 'MOD'));
select is(pg_temp.run_as('MOD', 'select public.admin_overview()'), 'reauth_required', 'F2: a signed-out moderator session is refused');
select is(pg_temp.run_as('ADM', 'select public.admin_list_audit()'), 'reauth_required', 'F2: a signed-out admin session is refused');
select is(pg_temp.run_as('ADM', pg_temp.grant_sql('U-DRV')), 'reauth_required', 'F2: a signed-out session does not pass the step-up');
select * from finish();
rollback;
