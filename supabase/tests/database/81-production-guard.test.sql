-- B23 part 3 (design 02 §14.6, T-SEED-*): the production guard. An empty production database passes; each kind of
-- demo data, and each demo deployment setting, is named. Fictitious rows only; everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);
set local search_path = "$user", public, extensions;

create function pg_temp.rules() returns text
language sql as $$
  select coalesce(string_agg(g.rule || ':' || g.found, ' ' order by g.rule), '') from private.production_guard() as g
$$;

select set_config('app.env', 'production', true);
select set_config('app.auth_allowed_tids', 'aaaaaaaa-0000-4000-8000-000000000001', true);

-- The integration job's canary run meets the sign-ins the integration suite left behind: they are set aside, and
-- like everything here that is rolled back. Only what really signed in goes, so rows a migration or a seed left
-- would still fail T-SEED-03.
delete from private.identity_links
  where user_id in (select i.user_id from auth.identities as i where i.last_sign_in_at is not null);
delete from auth.identities where last_sign_in_at is not null;

select is(pg_temp.rules(), '', 'T-SEED-03: an empty production database passes');

insert into auth.users (id, aud, role, email) values
  ('5f230000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'guard.one@usj.edu.test'),
  ('5f230000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'guard.two@usj.edu.test');
insert into public.profiles (id, first_name, last_name, badge)
  values ('5f230000-0000-4000-8000-000000000001', 'Guard', 'One', 'student');
insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('guard-one', '5f230000-0000-4000-8000-000000000001', '{"sub":"guard-one","email":"guard.one@usj.edu.test"}', 'azure');
select is(pg_temp.rules(), '', 'T-SEED-04: a member who is not demo data passes');

savepoint s;
update public.profiles set is_demo = true where id = '5f230000-0000-4000-8000-000000000001';
select is(pg_temp.rules(), 'demo_profile:1', 'T-SEED-05: a demo profile is refused');
rollback to s;

update auth.identities set identity_data = '{"sub":"guard-one","email":"guard.one@demo.usj.test"}'
  where provider_id = 'guard-one';
insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('guard-two', '5f230000-0000-4000-8000-000000000002', '{"sub":"guard-two","email":"Two@NET.Demo.USJ.test"}', 'azure');
select is(pg_temp.rules(), 'demo_domain:2', 'T-SEED-06: demo.usj.test and its subdomains are refused, whatever the case');
update auth.identities set identity_data = '{"sub":"guard-one","email":"guard.one@notdemo.usj.test"}'
  where provider_id = 'guard-one';
delete from auth.identities where provider_id = 'guard-two';
select is(pg_temp.rules(), '', 'T-SEED-07: a domain that only ends in the same letters passes');
rollback to s;

insert into private.identity_links (user_id, provider, issuer, tid, oid, email)
  values ('5f230000-0000-4000-8000-000000000001', 'azure', 'https://issuer.test', '11111111-1111-4111-8111-111111111111',
    '5f230000-0000-4000-8000-00000000000a', 'guard.one@usj.edu.test');
select is(pg_temp.rules(), 'demo_tenant:1', 'T-SEED-08: an identity of the demo tenant is refused');
rollback to s;

select set_config('app.auth_allowed_tids', 'aaaaaaaa-0000-4000-8000-000000000001,11111111-1111-4111-8111-111111111111', true);
select is(pg_temp.rules(), 'demo_tenant:1', 'T-SEED-09: a deployment that allows the demo tenant is refused');
select set_config('app.auth_allowed_tids', 'aaaaaaaa-0000-4000-8000-000000000001', true);

update auth.identities set provider = 'keycloak' where provider_id = 'guard-one';
select is(pg_temp.rules(), 'keycloak_identity:1', 'T-SEED-10: a Keycloak identity is refused');
rollback to s;

update auth.identities set identity_data = '{"sub":"guard-one","email":"\"a@b\"@demo.usj.test"}'
  where provider_id = 'guard-one';
select is(pg_temp.rules(), 'demo_domain:1', 'T-SEED-16: the domain is what follows the last @');
rollback to s;

insert into private.identity_links (user_id, provider, issuer, tid, oid, email)
  values ('5f230000-0000-4000-8000-000000000001', 'azure', 'https://issuer.test', 'aaaaaaaa-0000-4000-8000-000000000001',
    '5f230000-0000-4000-8000-00000000000b', 'guard.one@demo.usj.test');
select is(pg_temp.rules(), 'demo_domain:1', 'T-SEED-17: a link with a demo address is refused');
rollback to s;

-- A sign-in that has not had its first token has no identity_links row yet: the tenant claim names it.
update auth.identities set identity_data = identity_data || '{"custom_claims":{"tid":"11111111-1111-4111-8111-111111111111"}}'
  where provider_id = 'guard-one';
select is(pg_temp.rules(), 'demo_tenant:1', 'T-SEED-13: a demo tenant claim is refused before any link exists');
rollback to s;

-- preflight.sh asks before deploy.sh writes the database settings, so it asks about the data only.
select set_config('app.env', 'staging', true);
select set_config('app.auth_allowed_tids', '11111111-1111-4111-8111-111111111111', true);
select is((select count(*) from private.production_guard(false)), 0::bigint,
  'T-SEED-14: without the settings, stale deployment settings are not judged');
update public.profiles set is_demo = true where id = '5f230000-0000-4000-8000-000000000001';
select is((select string_agg(g.rule, ' ') from private.production_guard(false) as g), 'demo_profile',
  'T-SEED-15: the data rules still are');
rollback to s;

select set_config('app.env', 'staging', true);
select is(pg_temp.rules(), 'app_env:1', 'T-SEED-11: a database that does not say it is production is refused');
select set_config('app.env', 'production', true);

-- The settings guard refuses `demo` when app.env says production, so it is written while the database says local.
select set_config('app.env', 'local', true);
update public.app_settings set value = '"demo"' where key = 'profile';
select set_config('app.env', 'production', true);
select is(pg_temp.rules(), 'timing_profile:1', 'T-SEED-12: the demo timing profile is refused');
rollback to s;

select ok(not has_function_privilege('authenticated', 'private.production_guard(boolean)', 'execute'),
  'a member cannot run the guard');
select ok(not has_function_privilege('anon', 'private.production_guard(boolean)', 'execute'), 'nor can anon');

-- A fresh host runs the migrations before Auth has made auth.identities, and Postgres checks a `language sql`
-- body as it creates the function: plpgsql resolves its tables only when it runs.
select is(
  (select l.lanname::text from pg_catalog.pg_proc as p join pg_catalog.pg_language as l on l.oid = p.prolang
   where p.oid = 'private.production_guard(boolean)'::regprocedure),
  'plpgsql', 'the guard can be created before the tables it reads');

select * from finish();
rollback;
