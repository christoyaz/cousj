-- B09: the Before User Created hook (08 §5.5, rules B1 to B9; T-HOOK-BUC-01 to -11; BR-01.2). Every refusal is
-- the one generic 403 not_eligible (no oracle for which rule failed, 08 §5.4 step 6). The events are the shape
-- GoTrue sends (captured from a real sign-in of the fictitious persona karim.haddad on the local stack,
-- Thu 12 Nov 2026): the claims sit in user.user_metadata, copied by GoTrue from the provider, and
-- user.identities is still empty, because the hook runs before the user and its identity exist (see the
-- B09 record). The Custom Access Token hook re-checks the stored identity on every token (C1 to C3).
-- Fictitious data only: .test domains, fake tenant ids. Rolled back.
begin;
select plan(41);

-- Independent of the live stack: the idp suite signs the same fictitious personas in on this database, so
-- their accounts are removed first, inside this rolled-back transaction (B09 review of the local loop).
delete from auth.users;

-- The local profile (08 §5.1, 01 §8.1): keycloak, the realm's fake tenant, both demo domains.
create function pg_temp.local_profile() returns void
language sql
as $$
  select set_config('app.auth_allowed_providers', 'keycloak', true);
  select set_config('app.auth_allowed_tids', '11111111-1111-4111-8111-111111111111', true);
  select set_config('app.auth_allowed_email_domains', 'demo.usj.test,net.demo.usj.test', true);
$$;

-- The production profile's shape (08 §5.1: azure only, one tenant, the members' domains), with fictitious
-- stand-ins for USJ's tenant and domains (CLAUDE.md: fake tenant ids and .test domains only).
create function pg_temp.production_profile() returns void
language sql
as $$
  select set_config('app.auth_allowed_providers', 'azure', true);
  select set_config('app.auth_allowed_tids', '33333333-3333-4333-8333-333333333333', true);
  select set_config('app.auth_allowed_email_domains', 'usj.test,net.usj.test', true);
$$;

-- T-HOOK-BUC-10's event: the real Keycloak shape (GoTrue's built-in keycloak provider, the flat mappers of
-- 01 §8.2), sanitised (the ids are the persona's fixed fake ids; the ip address and the event uuid removed).
create function pg_temp.keycloak_user() returns jsonb
language sql
as $$
  select '{
    "id": "3dae03c4-b146-44a5-a3d5-16e0c18c4b04",
    "aud": "authenticated",
    "role": "",
    "email": "karim.haddad@net.demo.usj.test",
    "phone": "",
    "identities": [],
    "app_metadata": {"provider": "keycloak", "providers": ["keycloak"]},
    "is_anonymous": false,
    "user_metadata": {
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
    }
  }'::jsonb
$$;

-- The Entra-shaped member (08 §5.12 item 2, T-HOOK-BUC-01): GoTrue's azure provider puts the standard
-- claims at the top of the identity data and Entra's optional claims (tid, oid, acct, xms_edov) in
-- custom_claims [V, GoTrue oidc.go]; fictitious tenant, object id and address.
create function pg_temp.entra_user() returns jsonb
language sql
as $$
  select '{
    "email": "rita.hamdan@net.usj.test",
    "identities": [],
    "app_metadata": {"provider": "azure", "providers": ["azure"]},
    "user_metadata": {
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
    }
  }'::jsonb
$$;

-- Runs the hook on a user and returns its answer.
create function pg_temp.buc(p_user jsonb) returns jsonb
language sql
as $$
  select private.hook_before_user_created(jsonb_build_object(
    'user', p_user,
    'metadata', jsonb_build_object('name', 'before-user-created', 'time', '2026-11-12T01:08:19Z')))
$$;

create function pg_temp.refused(p_answer jsonb) returns boolean
language sql
as $$
  select p_answer = '{"error": {"http_code": 403, "message": "not_eligible"}}'::jsonb
$$;

-- Allowed: the two shapes in their own profile.
select pg_temp.production_profile();
select is(pg_temp.buc(pg_temp.entra_user()), '{}'::jsonb, 'T-HOOK-BUC-01: the Entra-shaped member is allowed (production profile)');
select pg_temp.local_profile();
select is(pg_temp.buc(pg_temp.keycloak_user()), '{}'::jsonb, 'T-HOOK-BUC-10: the real Keycloak shape is allowed (local profile)');
select is(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{user_metadata,custom_claims,acct}', '"0"')), '{}'::jsonb, 'acct "0" as a string is a member (08 §5.5 B5)');
select is(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{email}', '"Karim.Haddad@NET.Demo.USJ.test"')), '{}'::jsonb, 'the domain is lower-cased before the check (B6)');
select is(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{user_metadata,custom_claims,tid}', '"11111111-1111-4111-8111-111111111111"')), '{}'::jsonb, 'the allowed tenant as GoTrue sends it');

-- B1: the provider must be allowed in this profile.
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{app_metadata,provider}', '"google"'))), 'B1: a provider outside the list is refused');
select pg_temp.production_profile();
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{user_metadata,custom_claims,tid}', '"33333333-3333-4333-8333-333333333333"'))), 'T-HOOK-BUC-07: Keycloak in the production profile is refused');
-- B2: a sign-up never carries two identities.
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{identities}', '[{"provider": "azure"}, {"provider": "keycloak"}]'))), 'B2: two identities are refused');
-- B3: the tenant.
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,tid}', '"22222222-2222-4222-8222-222222222222"'))), 'T-HOOK-BUC-02: a foreign tenant is refused');
select ok(pg_temp.refused(pg_temp.buc(pg_temp.entra_user() #- '{user_metadata,custom_claims,tid}')), 'B3: a missing tid is refused');
-- B4: the object id.
select ok(pg_temp.refused(pg_temp.buc(pg_temp.entra_user() #- '{user_metadata,custom_claims,oid}')), 'T-HOOK-BUC-06: a missing oid is refused');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,oid}', '"not-a-uuid"'))), 'T-HOOK-BUC-06: a non-UUID oid is refused');
-- B5: guests.
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,acct}', '1'))), 'T-HOOK-BUC-03: a guest (acct 1) is refused');
select ok(pg_temp.refused(pg_temp.buc(pg_temp.entra_user() #- '{user_metadata,custom_claims,acct}')), 'B5: a missing acct is refused');
-- B6: the domain after the last @.
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{email}', '"lookalike@usj.edu"'))), 'T-HOOK-BUC-04: the look-alike domain usj.edu is refused');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{email}', '"maya.khoury@demo.usj.test"'))), 'T-HOOK-BUC-09: a demo domain in the production profile is refused');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{email}', '"rita@net.usj.test@evil.test"'))), 'B6: the domain is the part after the last @');
select ok(pg_temp.refused(pg_temp.buc(pg_temp.entra_user() - 'email')), 'B6: a missing e-mail is refused');
-- B7: the verified e-mail domain.
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,xms_edov}', 'false'))), 'T-HOOK-BUC-05: xms_edov false is refused');
select ok(pg_temp.refused(pg_temp.buc(pg_temp.entra_user() #- '{user_metadata,custom_claims,xms_edov}')), 'T-HOOK-BUC-05: a missing xms_edov is refused');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,xms_edov}', '"true"'))), 'B7: xms_edov must be the boolean true');
-- B9: one (tid, oid) is one account.
insert into auth.users (id, email) values ('b0900000-0000-4000-8000-000000000101', 'rita.hamdan@net.usj.test');
insert into public.profiles (id, first_name, last_name) values ('b0900000-0000-4000-8000-000000000101', 'Rita', 'Hamdan');
insert into private.identity_links (user_id, provider, issuer, tid, oid, email)
values ('b0900000-0000-4000-8000-000000000101', 'azure', 'https://login.microsoftonline.test', '33333333-3333-4333-8333-333333333333', '0e000000-0000-4000-8000-000000000015', 'rita.hamdan@net.usj.test');
select ok(pg_temp.refused(pg_temp.buc(pg_temp.entra_user())), 'B9: an identity already linked to another account is refused (08 §5.6 relink)');
delete from auth.users where id = 'b0900000-0000-4000-8000-000000000101';
select is(pg_temp.buc(pg_temp.entra_user()), '{}'::jsonb, 'B9: allowed again once that account is gone');

-- B8 (08 §13.3): the keyed hash of a banned identity, kept after its account is deleted. The bans below are
-- rows only (admin_apply_sanction's own writes are pgTAP 60); the action id has no foreign key.
select pg_temp.production_profile();
-- No ban stands, so there is nothing to look up and no key is needed (the local stack has none).
select is((select count(*) from vault.secrets where name = 'ban_hash_key') + (select count(*) from private.banned_subjects),
  0::bigint, 'B8 setup: no ban_hash_key in Vault and no banned subject');
select is(pg_temp.buc(pg_temp.entra_user()), '{}'::jsonb, 'B8: with no ban standing, sign-up needs no ban_hash_key');
select vault.create_secret('fictitious-test-key-b40-b8', 'ban_hash_key', 'B8 pgTAP only; rolled back');
insert into private.banned_subjects (subject_hash, action_id)
values (private.subject_hash('33333333-3333-4333-8333-333333333333', '0e000000-0000-4000-8000-000000000015'), gen_random_uuid());
select ok(pg_temp.refused(pg_temp.buc(pg_temp.entra_user())), 'T-HOOK-BUC-08: the subject of an active ban is refused');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,oid}', '"0E000000-0000-4000-8000-000000000015"'))),
  'B8: the same object id in upper case is the same subject');
select is(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,oid}', '"0e000000-0000-4000-8000-000000000016"')), '{}'::jsonb,
  'B8: another person is still allowed while a ban stands');
-- A suspension kept after an account deletion (B43, row with an end date) refuses its identity exactly as a ban does, until the row goes.
insert into private.banned_subjects (subject_hash, action_id, until)
values (private.subject_hash('33333333-3333-4333-8333-333333333333', '0e000000-0000-4000-8000-000000000017'), gen_random_uuid(), now() + interval '3 days');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,oid}', '"0e000000-0000-4000-8000-000000000017"'))),
  'B43: the identity of a suspension kept after a deletion is refused until it ends');
delete from private.banned_subjects where until is not null;
select is(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,oid}', '"0e000000-0000-4000-8000-000000000017"')), '{}'::jsonb,
  'B43: and allowed once that row is removed');
-- A ban stands but the key is gone: nothing can be checked, so nobody new gets in.
delete from vault.secrets where name = 'ban_hash_key';
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.entra_user(), '{user_metadata,custom_claims,oid}', '"0e000000-0000-4000-8000-000000000016"'))),
  'B8: a ban without ban_hash_key refuses every sign-up (fails closed)');
-- A lift deletes the row (admin_lift_sanction, pgTAP 62).
delete from private.banned_subjects;
select is(pg_temp.buc(pg_temp.entra_user()), '{}'::jsonb, 'B8: allowed again once the ban is lifted');

-- T-HOOK-BUC-11: the nested shape a single custom_claims mapper would produce.
select pg_temp.local_profile();
select ok(
  pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{user_metadata,custom_claims}',
    jsonb_build_object('custom_claims', pg_temp.keycloak_user() -> 'user_metadata' -> 'custom_claims')))),
  'T-HOOK-BUC-11: custom_claims.custom_claims.tid is refused'
);

-- The four edge personas of personas.json (B07; the B08a review R2-2), as the realm sends them.
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{user_metadata,custom_claims,tid}', '"22222222-2222-4222-8222-222222222222"'))), 'foreign.tenant (B3) is refused');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{user_metadata,custom_claims,acct}', '1'))), 'guest.acct1 (B5) is refused');
select ok(pg_temp.refused(pg_temp.buc(jsonb_set(pg_temp.keycloak_user(), '{email}', '"lookalike@usj.edu"'))), 'lookalike (B6) is refused');
select ok(pg_temp.refused(pg_temp.buc(pg_temp.keycloak_user() #- '{user_metadata,custom_claims,oid}')), 'no.oid (B4) is refused');

-- Fail closed: no allow-list set, a malformed event.
select set_config('app.auth_allowed_tids', '', true);
select ok(pg_temp.refused(pg_temp.buc(pg_temp.keycloak_user())), 'an empty tenant list refuses everyone (the deploy script sets it)');
select pg_temp.local_profile();
select ok(pg_temp.refused(private.hook_before_user_created('{"metadata": {}}')), 'an event without a user is refused, not raised');
select ok(pg_temp.refused(private.hook_before_user_created('null')), 'a null event is refused');

-- Grants (08 §5.5): only GoTrue's role runs the hooks.
select ok(
  has_function_privilege('supabase_auth_admin', 'private.hook_before_user_created(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'private.hook_before_user_created(jsonb)', 'execute')
  and not has_function_privilege('anon', 'private.hook_before_user_created(jsonb)', 'execute')
  and not has_function_privilege('service_role', 'private.hook_before_user_created(jsonb)', 'execute'),
  'only supabase_auth_admin may execute the Before User Created hook'
);

select * from finish();
rollback;
