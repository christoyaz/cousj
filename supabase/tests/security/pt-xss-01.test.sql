-- PT-XSS-01 and PT-XSS-02 (design 08 §25.4): markup in a name that arrives from the identity provider. The identity
-- is planted as GoTrue stores it (auth.identities.identity_data), the sign-in hook provisions the member from it, and
-- the name reaches readers as the same plain text: nothing runs or rewrites it on the server, so the app and the
-- console draw it as text (their component tests). Fictitious data only. Rolled back.
begin;
select plan(4);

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

create function pg_temp.hostile_data() returns jsonb
language sql
as $$
  select jsonb_set(jsonb_set(pg_temp.keycloak_data(),
    '{custom_claims,given_name}', to_jsonb('<img src=x onerror=alert(1)>'::text)),
    '{custom_claims,family_name}', to_jsonb((E'<script>\x01</script>"''&')::text))
$$;

select pg_temp.auth_user(1, 'keycloak', pg_temp.hostile_data());
select is(
  (select a -> 'claims' ->> 'app_status' from pg_temp.cat(1) as a),
  'active',
  'PT-XSS-01: a member whose provider sends markup signs in'
);
select is(
  (select row(p.first_name, p.last_name)::text from public.profiles as p where p.id = pg_temp.uid(1)),
  row('<img src=x onerror=alert(1)>'::text, '<script> </script>"''&'::text)::text,
  'PT-XSS-01 and PT-XSS-02: the name is stored as the text sent, control characters aside'
);
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(1), 'role', 'authenticated')::text, true);
select set_config('role', 'authenticated', true);
select is(
  (select public.get_my_profile() ->> 'first_name'),
  '<img src=x onerror=alert(1)>',
  'PT-XSS-01: a reader gets the same text, not an entity and not markup rewritten'
);
reset role;
select is(
  private.clean_name(repeat('<b>', 40)),
  left(repeat('<b>', 40), 60),
  'PT-XSS-01: a long hostile name is cut at 60 characters like any other'
);

select * from finish();
rollback;
