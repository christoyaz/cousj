-- B09: the Custom Access Token hook (08 §5.5, rules C1 to C7; T-HOOK-CAT-01 to -08), with the first-login
-- provisioning of C3 (identity_links, profiles, profile_private in one transaction) and the claims C7 adds.
-- It runs on every token, refreshes included, so it also refuses an account created before B09 whose
-- identity is not eligible (the B08a review R2-2), and the ID-token grant that skips the other hook
-- (08 §5.6). The identities are as GoTrue stores them (auth.identities.identity_data). Fictitious data only.
-- Rolled back.
begin;
select plan(66);

-- Independent of the live stack: the idp suite signs the same fictitious personas in on this database, so
-- their accounts are removed first, inside this rolled-back transaction (B09 review of the local loop).
delete from auth.users;

select set_config('app.auth_allowed_providers', 'keycloak,azure', true);
select set_config('app.auth_allowed_tids', '11111111-1111-4111-8111-111111111111,33333333-3333-4333-8333-333333333333', true);
-- Both profiles' domains, as in 05 (the Entra-shaped fixture's net.usj.test included): C3 applies B6 again.
select set_config('app.auth_allowed_email_domains', 'demo.usj.test,net.demo.usj.test,usj.test,net.usj.test', true);

-- The Keycloak identity of T-HOOK-BUC-10 as GoTrue stores it (the persona karim.haddad).
create function pg_temp.keycloak_data() returns jsonb
language sql
as $$
  select '{
    "iss": "http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev",
    "sub": "5b000000-0000-4000-8000-000000000001",
    "name": "Karim Haddad",
    "email": "karim.haddad@net.demo.usj.test",
    "full_name": "Karim Haddad",
    "provider_id": "5b000000-0000-4000-8000-000000000001",
    "custom_claims": {
      "oid": "0d000000-0000-4000-8000-000000000001",
      "tid": "11111111-1111-4111-8111-111111111111",
      "acct": 0,
      "roles": ["student"],
      "xms_edov": true,
      "given_name": "Karim",
      "family_name": "Haddad",
      "preferred_username": "karim.haddad"
    },
    "email_verified": true,
    "phone_verified": false
  }'::jsonb
$$;

-- The Entra-shaped identity (08 §5.12 item 2): standard claims at the top, Entra's in custom_claims.
create function pg_temp.entra_data() returns jsonb
language sql
as $$
  select '{
    "iss": "https://login.microsoftonline.com/33333333-3333-4333-8333-333333333333/v2.0",
    "sub": "entra-pairwise-sub-0001",
    "name": "Rita Hamdan",
    "email": "rita.hamdan@net.usj.test",
    "given_name": "Rita",
    "family_name": "Hamdan",
    "provider_id": "entra-pairwise-sub-0001",
    "custom_claims": {
      "tid": "33333333-3333-4333-8333-333333333333",
      "oid": "0e000000-0000-4000-8000-000000000015",
      "acct": 0,
      "xms_edov": true
    }
  }'::jsonb
$$;

-- An auth user with one identity and one session created p_age ago.
create function pg_temp.auth_user(p_n int, p_provider text, p_data jsonb, p_age interval default interval '1 minute') returns void
language sql
as $$
  insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (
    ('c0900000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid,
    'user' || p_n || '.' || (p_data ->> 'email'),
    p_data,
    jsonb_build_object('provider', p_provider, 'providers', jsonb_build_array(p_provider))
  );
  insert into auth.identities (user_id, provider_id, provider, identity_data)
  values (('c0900000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid, 'fixture-sub-' || p_n, p_provider, p_data);
  insert into auth.sessions (id, user_id, created_at)
  values (('5c090000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid, ('c0900000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid, now() - p_age);
$$;

create function pg_temp.uid(p_n int) returns uuid
language sql
as $$ select ('c0900000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid $$;

-- The event GoTrue sends: the user, the claims it is about to sign (user_metadata included), the method.
create function pg_temp.cat(p_n int, p_method text default 'oauth', p_extra jsonb default '{}') returns jsonb
language sql
as $$
  select private.hook_custom_access_token(jsonb_build_object(
    'user_id', pg_temp.uid(p_n),
    'claims', jsonb_build_object(
      'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated', 'exp', 1794449299, 'iat', 1794445699,
      'sub', pg_temp.uid(p_n), 'role', 'authenticated', 'aal', 'aal1', 'email', 'x@net.demo.usj.test',
      'phone', '', 'is_anonymous', false,
      'session_id', ('5c090000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid,
      'app_metadata', '{"provider": "keycloak"}'::jsonb,
      'user_metadata', (select u.raw_user_meta_data from auth.users as u where u.id = pg_temp.uid(p_n))) || p_extra,
    'authentication_method', p_method))
$$;

create function pg_temp.refused(p_answer jsonb) returns boolean
language sql
as $$ select p_answer = '{"error": {"http_code": 403, "message": "not_eligible"}}'::jsonb $$;

-- T-HOOK-CAT-01: the first token provisions the member and adds the claims.
select pg_temp.auth_user(1, 'keycloak', pg_temp.keycloak_data());
select is(
  (select jsonb_build_object('app_status', a -> 'claims' -> 'app_status', 'app_priv', a -> 'claims' -> 'app_priv')
   from pg_temp.cat(1) as a),
  '{"app_status": "active", "app_priv": []}'::jsonb,
  'T-HOOK-CAT-01: the first token carries app_status active and an empty app_priv'
);
select is(
  (select row(l.provider, l.issuer, l.tid::text, l.oid::text, l.email, l.email_domain, l.first_seen_at = now(), l.last_sso_at = now())::text
   from private.identity_links as l where l.user_id = pg_temp.uid(1)),
  row('keycloak', 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev', '11111111-1111-4111-8111-111111111111',
      '0d000000-0000-4000-8000-000000000001', 'karim.haddad@net.demo.usj.test', 'net.demo.usj.test', true, true)::text,
  'T-HOOK-CAT-01: the identity_links row, keyed on tid + oid, from the provider-written identity'
);
select is(
  (select row(p.first_name, p.last_name, p.badge::text, p.is_demo, pp.account_status::text, pp.badge_source::text, pp.onboarded_at is null)::text
   from public.profiles as p join public.profile_private as pp on pp.user_id = p.id where p.id = pg_temp.uid(1)),
  row('Karim', 'Haddad', 'student', false, 'active', 'idp_role', true)::text,
  'T-HOOK-CAT-01: the profiles and profile_private rows (the badge from the IdP role, not onboarded yet)'
);
select is((select count(*)::int from private.session_sso where session_id = '5c090000-0000-4000-8000-000000000001' and user_id = pg_temp.uid(1) and sso_at = now()), 1, 'C4: the SSO time of this session is stored for step-up');
select ok(
  (select a -> 'claims' ?& array['iss', 'aud', 'exp', 'iat', 'sub', 'role', 'aal', 'session_id', 'email', 'phone', 'is_anonymous'] from pg_temp.cat(1) as a),
  'the required claims are kept (08 §5.5)'
);
select ok((select not (a -> 'claims' ? 'app_badge') and not (a -> 'claims' ? 'app_role') from pg_temp.cat(1) as a), 'no role or badge claim (C7; S0-19)');
select is((select count(*)::int from public.profiles where id = pg_temp.uid(1)), 1, 'a second token provisions nothing twice');

-- T-HOOK-CAT-03: a refresh keeps the SSO times.
update private.identity_links set last_sso_at = now() - interval '2 hours' where user_id = pg_temp.uid(1);
update private.session_sso set sso_at = now() - interval '2 hours' where session_id = '5c090000-0000-4000-8000-000000000001';
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(1, 'token_refresh') as a), 'active', 'T-HOOK-CAT-03: a refresh still gets its claims');
select is((select last_sso_at from private.identity_links where user_id = pg_temp.uid(1)), now() - interval '2 hours', 'T-HOOK-CAT-03: a refresh leaves last_sso_at unchanged');
select is((select sso_at from private.session_sso where session_id = '5c090000-0000-4000-8000-000000000001'), now() - interval '2 hours', 'T-HOOK-CAT-03: a refresh leaves session_sso unchanged');
select pg_temp.cat(1, 'oauth');
select is((select last_sso_at from private.identity_links where user_id = pg_temp.uid(1)), now(), 'C4: a new sign-in sets last_sso_at');
select is((select sso_at from private.session_sso where session_id = '5c090000-0000-4000-8000-000000000001'), now(), 'C4: a new sign-in moves the session''s SSO time');

-- C4 is an allow-list: only an IdP sign-in (authentication_method 'oauth') counts for step-up (08 §5.9). An MFA
-- verify or an event without a method mints a token for the session but is no new SSO (B09 review round 2, F1).
update private.identity_links set last_sso_at = now() - interval '2 hours' where user_id = pg_temp.uid(1);
update private.session_sso set sso_at = now() - interval '2 hours' where session_id = '5c090000-0000-4000-8000-000000000001';
select pg_temp.cat(1, 'totp');
select is((select sso_at from private.session_sso where session_id = '5c090000-0000-4000-8000-000000000001'), now() - interval '2 hours', 'C4: a totp token leaves the session''s SSO time unchanged');
select pg_temp.cat(1, 'mfa/phone');
select is((select sso_at from private.session_sso where session_id = '5c090000-0000-4000-8000-000000000001'), now() - interval '2 hours', 'C4: an mfa/phone token leaves the session''s SSO time unchanged');
select pg_temp.cat(1, 'mfa/webauthn');
select is((select sso_at from private.session_sso where session_id = '5c090000-0000-4000-8000-000000000001'), now() - interval '2 hours', 'C4: an mfa/webauthn token leaves the session''s SSO time unchanged');
select private.hook_custom_access_token(jsonb_build_object(
  'user_id', pg_temp.uid(1), 'claims', jsonb_build_object('session_id', '5c090000-0000-4000-8000-000000000001'::uuid)));
select is((select sso_at from private.session_sso where session_id = '5c090000-0000-4000-8000-000000000001'), now() - interval '2 hours', 'C4: a token without authentication_method leaves the session''s SSO time unchanged');
select is((select last_sso_at from private.identity_links where user_id = pg_temp.uid(1)), now() - interval '2 hours', 'C4: none of those tokens sets last_sso_at');

-- T-HOOK-CAT-08: editing user_metadata (or the claims built from it) changes nothing.
update auth.users set raw_user_meta_data = raw_user_meta_data || '{"app_priv": ["admin"], "role": "admin", "custom_claims": {"tid": "22222222-2222-4222-8222-222222222222"}}' where id = pg_temp.uid(1);
select is((select a -> 'claims' -> 'app_priv' from pg_temp.cat(1, 'token_refresh', '{"app_priv": ["admin"]}') as a), '[]'::jsonb, 'T-HOOK-CAT-08: claiming admin in user_metadata leaves app_priv empty');
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(1, 'token_refresh') as a), 'active', 'T-HOOK-CAT-08: a tenant edited into user_metadata is ignored (the identity counts)');

-- C7 for staff: app_priv lists the roles of an active account, for the UI only.
insert into public.user_roles (user_id, role, reason) values (pg_temp.uid(1), 'admin', 'deployment bootstrap');
select is((select a -> 'claims' -> 'app_priv' from pg_temp.cat(1, 'token_refresh') as a), '["admin"]'::jsonb, 'C7: app_priv carries the admin role');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '7 days' where user_id = pg_temp.uid(1);
select is(
  (select jsonb_build_object('s', a -> 'claims' -> 'app_status', 'p', a -> 'claims' -> 'app_priv') from pg_temp.cat(1, 'token_refresh') as a),
  '{"s": "suspended", "p": []}'::jsonb,
  'C7: a suspended account gets app_status suspended and no privilege'
);
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid(1);
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(1, 'token_refresh') as a), 'banned', 'C7: a banned account keeps a restricted session (08 §5.8)');

-- T-HOOK-CAT-07: an account being deleted gets no token.
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid(1);
select is(pg_temp.cat(1, 'token_refresh'), '{"error": {"http_code": 403, "message": "account_inactive"}}'::jsonb, 'T-HOOK-CAT-07: a deleting account is refused (C6)');

-- The Entra-shaped fixture through this hook (08 §5.12 item 2), with and without the optional names.
select pg_temp.auth_user(2, 'azure', pg_temp.entra_data());
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(2) as a), 'active', 'the Entra-shaped identity passes the Custom Access Token hook');
select is(
  (select row(p.first_name, p.last_name, p.badge::text, pp.badge_source::text)::text from public.profiles as p join public.profile_private as pp on pp.user_id = p.id where p.id = pg_temp.uid(2)),
  row('Rita', 'Hamdan', null::text, null::text)::text,
  'Entra: given_name and family_name; a member with no IdP role and an unmapped domain has no badge (02 §6.1.1)'
);
select is((select provider || '/' || tid::text from private.identity_links where user_id = pg_temp.uid(2)), 'azure/33333333-3333-4333-8333-333333333333', 'Entra: the azure link and its tenant');
select pg_temp.auth_user(3, 'azure', jsonb_set(pg_temp.entra_data() - 'given_name' - 'family_name', '{custom_claims,oid}', '"0e000000-0000-4000-8000-000000000016"'));
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(3) as a), 'active', 'Entra without given_name and family_name passes');
select is((select first_name || '|' || last_name from public.profiles where id = pg_temp.uid(3)), 'Rita|Hamdan', 'the names fall back to name: its first word, then the rest');
select pg_temp.auth_user(4, 'azure', jsonb_set(pg_temp.entra_data() - 'given_name' - 'family_name' || '{"name": "Rita"}', '{custom_claims,oid}', '"0e000000-0000-4000-8000-000000000017"'));
select pg_temp.cat(4);
select is((select first_name || '|' || last_name from public.profiles where id = pg_temp.uid(4)), 'Rita|.', 'a one-word name gives the last name "."');
select pg_temp.auth_user(5, 'azure', jsonb_set(pg_temp.entra_data() - 'given_name' - 'family_name' - 'name', '{custom_claims,oid}', '"0e000000-0000-4000-8000-000000000018"'));
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(5) as a), 'active', 'no name at all never fails a sign-in');
select is((select first_name || '|' || last_name from public.profiles where id = pg_temp.uid(5)), '.|.', 'no name at all gives "." and "."');
select pg_temp.auth_user(6, 'azure', jsonb_set(jsonb_set(pg_temp.entra_data(), '{given_name}', to_jsonb(E'Ri\tta' || repeat('x', 80))), '{custom_claims,oid}', '"0e000000-0000-4000-8000-000000000019"'));
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(6) as a), 'active', 'a long name with a control character never fails a sign-in');
select is((select char_length(first_name) <= 60 and first_name !~ '[\x01-\x1F]' from public.profiles where id = pg_temp.uid(6)), true, 'the name is cleaned and cut to 60 characters');
-- The badge from the e-mail domain (08 §5.2: app role, then the domain; the demo mirror of net.usj.edu.lb).
select pg_temp.auth_user(7, 'keycloak', jsonb_set(jsonb_set(pg_temp.keycloak_data(), '{custom_claims}', (pg_temp.keycloak_data() -> 'custom_claims') - 'roles'), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000071"'));
select pg_temp.cat(7);
select is((select p.badge::text || '/' || pp.badge_source::text from public.profiles as p join public.profile_private as pp on pp.user_id = p.id where p.id = pg_temp.uid(7)), 'student/email_domain', 'no IdP role: a student domain gives the student badge from the domain');
select pg_temp.auth_user(8, 'keycloak', jsonb_set(jsonb_set(pg_temp.keycloak_data(), '{custom_claims,roles}', '["teacher"]'), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000081"'));
select pg_temp.cat(8);
select is((select badge::text from public.profiles where id = pg_temp.uid(8)), 'teacher', 'the IdP role wins over the domain');

-- T-HOOK-CAT-02: a foreign tenant that skipped the other hook (the ID-token path, 08 §5.6).
select pg_temp.auth_user(10, 'keycloak', jsonb_set(jsonb_set(pg_temp.keycloak_data(), '{custom_claims,tid}', '"22222222-2222-4222-8222-222222222222"'), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000042"'));
select ok(pg_temp.refused(pg_temp.cat(10)), 'T-HOOK-CAT-02: a foreign tenant gets no token (C2)');
select is((select count(*)::int from private.identity_links where user_id = pg_temp.uid(10)) + (select count(*)::int from public.profiles where id = pg_temp.uid(10)), 0, 'T-HOOK-CAT-02: nothing is provisioned');
-- The other edge personas created before B09 (B08a review R2-2): refused on every token, a refresh too.
select pg_temp.auth_user(11, 'keycloak', jsonb_set(jsonb_set(pg_temp.keycloak_data(), '{custom_claims,acct}', '1'), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000041"'));
select ok(pg_temp.refused(pg_temp.cat(11, 'token_refresh')), 'guest.acct1 created before B09 is refused at its next refresh (C2, B5)');
select pg_temp.auth_user(12, 'keycloak', pg_temp.keycloak_data() #- '{custom_claims,oid}');
select ok(pg_temp.refused(pg_temp.cat(12, 'token_refresh')), 'no.oid created before B09 is refused at its next refresh (C2, B4)');
-- lookalike (B6) created before B09: the right tenant, a look-alike domain. C3 applies B6 again at the
-- first provisioning, so it gets no token and no account (B09 review round 1).
select pg_temp.auth_user(19, 'keycloak', jsonb_set(jsonb_set(pg_temp.keycloak_data(), '{email}', '"lookalike@usj.edu"'), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000043"'));
select ok(pg_temp.refused(pg_temp.cat(19, 'token_refresh')), 'lookalike created before B09 is refused at its next refresh (C3, B6)');
select is((select count(*)::int from public.profiles where id = pg_temp.uid(19)) + (select count(*)::int from private.identity_links where user_id = pg_temp.uid(19)), 0, 'lookalike: nothing is provisioned');
-- B7 the same way (B09 review round 2): an unverified e-mail domain created before B09 is not provisioned.
select pg_temp.auth_user(20, 'keycloak', jsonb_set(jsonb_set(pg_temp.keycloak_data(), '{custom_claims,xms_edov}', 'false'), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000201"'));
select ok(pg_temp.refused(pg_temp.cat(20, 'token_refresh')), 'xms_edov false created before B09 is refused at its next refresh (C3, B7)');
select is((select count(*)::int from public.profiles where id = pg_temp.uid(20)) + (select count(*)::int from private.identity_links where user_id = pg_temp.uid(20)), 0, 'xms_edov false: nothing is provisioned');
select pg_temp.auth_user(13, 'keycloak', jsonb_set(pg_temp.keycloak_data() - 'email', '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000131"'));
select ok(pg_temp.refused(pg_temp.cat(13)), 'an identity without an e-mail cannot be provisioned and gets no token');
-- C1: a provider outside the list, two identities.
select pg_temp.auth_user(14, 'google', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000141"'));
select ok(pg_temp.refused(pg_temp.cat(14)), 'C1: an identity of a provider outside the list is refused');
select pg_temp.auth_user(15, 'keycloak', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000151"'));
insert into auth.identities (user_id, provider_id, provider, identity_data) values (pg_temp.uid(15), 'entra-second', 'azure', pg_temp.entra_data());
select ok(pg_temp.refused(pg_temp.cat(15)), 'T-HOOK-CAT-04: a user with two identities is refused (automatic linking, 08 §5.6)');
-- C1 with no identity at all: the count of no rows is NULL, which is refused too.
select pg_temp.auth_user(21, 'keycloak', pg_temp.keycloak_data());
delete from auth.identities where user_id = pg_temp.uid(21);
select ok(pg_temp.refused(pg_temp.cat(21)), 'C1: a user with no identity is refused');
-- T-HOOK-CAT-05: the stored link must match the identity.
select pg_temp.auth_user(16, 'keycloak', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000161"'));
select pg_temp.cat(16);
update private.identity_links set oid = '0d000000-0000-4000-8000-000000000162' where user_id = pg_temp.uid(16);
select ok(pg_temp.refused(pg_temp.cat(16, 'token_refresh')), 'T-HOOK-CAT-05: an identity whose oid differs from identity_links is refused (C3)');
update private.identity_links set oid = '0d000000-0000-4000-8000-000000000161', provider = 'azure' where user_id = pg_temp.uid(16);
select ok(pg_temp.refused(pg_temp.cat(16, 'token_refresh')), 'C3: a provider that differs from identity_links is refused');
-- C3 and B9: the same tid + oid on a second account is refused, and nothing is written.
select pg_temp.auth_user(17, 'keycloak', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000161"'));
select ok(pg_temp.refused(pg_temp.cat(17)), 'a second account with an identity already linked is refused');
select is((select count(*)::int from public.profiles where id = pg_temp.uid(17)), 0, 'the refused first login leaves no profile behind (one transaction)');

-- T-HOOK-CAT-06: a session older than 30 days must sign in again (C5).
select pg_temp.auth_user(18, 'keycloak', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000181"'), interval '31 days');
select is(pg_temp.cat(18, 'token_refresh'), '{"error": {"http_code": 401, "message": "reauth_required"}}'::jsonb, 'T-HOOK-CAT-06: a session created 31 days ago gets reauth_required');
update auth.sessions set created_at = now() - interval '29 days' where user_id = pg_temp.uid(18);
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(18, 'token_refresh') as a), 'active', 'a session of 29 days still refreshes');
delete from auth.sessions where user_id = pg_temp.uid(18);
select is(pg_temp.cat(18, 'token_refresh'), '{"error": {"http_code": 401, "message": "reauth_required"}}'::jsonb, 'a token for a session that does not exist is refused');

-- Fail closed.
select set_config('app.auth_allowed_providers', '', true);
select ok(pg_temp.refused(pg_temp.cat(2, 'token_refresh')), 'no provider list refuses every token');
select set_config('app.auth_allowed_providers', 'keycloak,azure', true);
select ok(pg_temp.refused(private.hook_custom_access_token('{"user_id": "not-a-uuid", "claims": {}}')), 'a malformed event is refused, not raised');
select ok(pg_temp.refused(private.hook_custom_access_token(jsonb_build_object('user_id', 'c0900000-0000-4000-8000-0000000000ff', 'claims', '{}'::jsonb))), 'an unknown user is refused');

select ok(
  has_function_privilege('supabase_auth_admin', 'private.hook_custom_access_token(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'private.hook_custom_access_token(jsonb)', 'execute')
  and not has_function_privilege('anon', 'private.hook_custom_access_token(jsonb)', 'execute')
  and not has_function_privilege('service_role', 'private.hook_custom_access_token(jsonb)', 'execute'),
  'only supabase_auth_admin may execute the Custom Access Token hook'
);

-- B8 again at the first provisioning (08 §5.5 C3): the Before User Created hook decides whether an account
-- exists before GoTrue creates it, so a deletion between the two can create one the hook never saw.
select vault.create_secret('fictitious-test-key-b40-c3', 'ban_hash_key', 'B8 pgTAP only; rolled back');
insert into private.banned_subjects (subject_hash, action_id)
values (private.subject_hash('11111111-1111-4111-8111-111111111111', '0d000000-0000-4000-8000-000000000300'), gen_random_uuid());
select pg_temp.auth_user(30, 'keycloak', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000300"'));
select ok(pg_temp.refused(pg_temp.cat(30)), 'C3/B8: a banned identity is not provisioned');
select is((select count(*)::int from public.profiles where id = pg_temp.uid(30))
  + (select count(*)::int from private.identity_links where user_id = pg_temp.uid(30)), 0, 'C3/B8: no profile and no link are written');
select pg_temp.auth_user(31, 'keycloak', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000301"'));
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(31) as a), 'active', 'C3/B8: another person is still provisioned');
-- A ban stands and the key is gone: nobody new is provisioned, members who have an account go on.
-- A member who still has an account signs in as before, banned or not (C7 marks the token; the app shows the
-- restricted page). The ban row is that member's own identity.
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid(31);
insert into private.banned_subjects (subject_hash, action_id)
values (private.subject_hash('11111111-1111-4111-8111-111111111111', '0d000000-0000-4000-8000-000000000301'), gen_random_uuid());
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(31) as a), 'banned', 'C3/B8: a banned member with an account signs in, marked banned');
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(31, 'token_refresh') as a), 'banned', 'C3/B8: and refreshes, marked banned');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid(31);
delete from vault.secrets where name = 'ban_hash_key';
select pg_temp.auth_user(32, 'keycloak', jsonb_set(pg_temp.keycloak_data(), '{custom_claims,oid}', '"0d000000-0000-4000-8000-000000000302"'));
select ok(pg_temp.refused(pg_temp.cat(32)), 'C3/B8: a ban without ban_hash_key provisions nobody');
select is((select a -> 'claims' ->> 'app_status' from pg_temp.cat(31, 'token_refresh') as a), 'active', 'C3/B8: an existing account needs no key');
delete from private.banned_subjects;

-- B47: every token pays for this hook, so C1's count and the identity come from one read (no gap between them).
select is((select count(*)::int from regexp_matches((select p.prosrc from pg_catalog.pg_proc as p
    where p.oid = 'private.hook_custom_access_token(jsonb)'::regprocedure), 'from auth[.]identities', 'g')), 1,
  'the hook reads auth.identities once');

select * from finish();
rollback;
