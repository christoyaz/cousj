# 07 · Identity and access

> Sources: design 08 §5–§6, design 01 §8. Written at: B51 (core), B105 (complete).
> Drafted Wed 23 Dec 2026 from main at 23cf21d; re-verified at the B105/B106 sign-off.

## Identity providers

Sign-in is single sign-on only, through Supabase Auth (GoTrue). The production compose file turns e-mail, phone and anonymous sign-up off whatever the `.env` says (`infra/compose/docker-compose.cousj.yml`).

| Environment    | Provider                                                                                          | State on main                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Local and CI   | Keycloak, realm `usj-dev`, fictitious personas ([infra/keycloak](../../infra/keycloak/README.md)) | built; `pnpm idp:test` signs the personas in                                                |
| Staging        | Keycloak (`AUTH_PROVIDER=keycloak` in `infra/compose/staging.plain.env`)                          | configured; the repository holds no record of a phone sign-in there (step B16c)             |
| USJ production | Microsoft Entra ID (GoTrue's `azure` provider)                                                    | the compose variables exist; never exercised. Needs USJ's app registration (design 01 §8.4) |

The provider in use is read at start from `get_public_config()`, so changing it needs no app build.

## App sign-in

PKCE in the system browser: `signInWithOAuth`, then `exchangeCodeForSession` (`apps/mobile/src/features/auth/sign-in.ts`). The provider's own tokens are removed from the session before it is kept. The session is encrypted with a fresh AES key per write; the key sits in SecureStore and the ciphertext in AsyncStorage (`apps/mobile/src/lib/large-secure-store.ts`). Sign out ends the app's session and location sharing; it does not sign out of the provider.

## The two hooks

Both are PostgreSQL functions in `supabase/migrations/20261112090000_b09_identity_roles_hooks.sql`. They fail closed.

| Hook                       | When                            | Checks                                                                                                                                                                                                                   |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `hook_before_user_created` | before an account exists        | allowed provider, tenant id, object id, member (not guest) account, e-mail domain, verified domain owner, no second account for the same tenant and object id                                                            |
| `hook_custom_access_token` | every token, refreshes included | exactly one identity of an allowed provider; tenant, object id and account again; first sign-in creates the profile; the link must still match; session at most 30 days old; no token while the account is being deleted |

- The allow-lists are database settings (`app.auth_allowed_providers`, `app.auth_allowed_tids`, `app.auth_allowed_email_domains`), written by `infra/scripts/deploy.sh`. An empty list allows nothing.
- A member is identified by tenant id and object id, never by e-mail (`private.identity_links`).
- The before-creation hook reads the provider's claims from `user_metadata.custom_claims`, the one accepted exception to never authorising on user metadata; every token then re-reads `auth.identities`.
- A ban stores a keyed hash of the identity (`private.banned_subjects`). **Not built yet (step B40):** the creation hook's rule that reads it (B8 in design 08 §5.5), and the function that signs a banned member out. Until then a banned member's token can still be refreshed (the hook refuses only accounts being deleted), and functions refuse them because of the account status (`supabase/migrations/20261220150000_b40_ban.sql`).

The token carries `app_status` and `app_priv` for the user interface only. Functions and policies read roles and status from the tables each time.

## Sessions and step-up

- Refresh tokens rotate; a session ends after 30 days (`GOTRUE_SESSIONS_TIMEBOX=720h` on staging, and rule C5 in the token hook).
- Only a real provider sign-in records an "SSO time" (`private.session_sso`). `private.assert_recent_sso` reads it: 8 hours for every staff call; a short window (`wallet.step_up_max_age`, or 10 minutes for sanctions) for role changes and sanctions.
- A blocked member, a suspension or a ban takes effect at once because every call re-checks the tables (`private.assert_active_member`).

## Authorisation model

| Layer               | Rule                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roles in PostgreSQL | `anon` gets only `get_public_config()`; `authenticated` reads what row-level security allows and calls granted functions; `service_role` calls `svc` functions |
| Row-level security  | on every table; no client INSERT, UPDATE or DELETE. Cells are listed in `security/rls-matrix.yaml` and tested in pgTAP                                         |
| Functions           | each takes the caller from `auth.uid()` and checks them; listed in `security/rpc-matrix.yaml`                                                                  |
| Member predicates   | `assert_active_member`, `assert_driver` (needs the licence and insurance attestation), ride context for seeing another member                                  |
| Realtime            | private channels with policies per topic ([chapter 08](08-realtime-and-notifications.md))                                                                      |

Staff roles are `moderator` and `admin` (admin includes moderator), in `public.user_roles`. `private.require_staff` checks, in order: the role on an active account, MFA (`aal2`) unless the database setting `app.staff_mfa_required` is `off`, and an SSO less than 8 hours old. The first admin is made on the host with `infra/scripts/bootstrap-admin.sh`; later grants go through `admin_grant_role`, which refuses self-grants and is audited. The member role (student, teacher, staff) is stored for totals only and grants nothing.

## Console sign-in

The server side is built (`require_staff`, `admin_whoami`, `admin_session_start`), and the console has its sign-in provider (`apps/console/src/auth/AuthProvider.tsx`). **Not built yet (step B19):** the `/login`, callback, MFA and no-access pages, sign-out in the shell and the session timeouts. No page calls the provider's sign-in, so a person cannot sign in to the console from its screens. MFA enrolment is off in the local configuration (`supabase/config.toml`, `[auth.mfa.totp]`).

TODO(docs): the console sign-in and MFA enrolment as built, B19.

Account deletion is **not built yet** (step B43): the `deleting` state is enforced, but no member call requests it.
