# 07 · Identity and access

> Sources: design 08 §5–§6, design 01 §8. Written at: B51 (core), B105 (complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Identity providers

Sign-in is single sign-on only, through Supabase Auth (GoTrue). The production compose file turns e-mail, phone and anonymous sign-up off whatever the `.env` says (`infra/compose/docker-compose.cousj.yml`; no test asserts these three lines). `infra/scripts/preflight.sh` also refuses any `ENABLE_*` sign-up or auto-confirm value other than false (`tools/checks/host-scripts.test.ts`), and `tools/keycloak/gotrue.int.test.ts` proves the sign-up refusal on the local stack.

| Environment    | Provider                                                                                          | State on main                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Local and CI   | Keycloak, realm `usj-dev`, fictitious personas ([infra/keycloak](../../infra/keycloak/README.md)) | built; `pnpm idp:test` signs the personas in                                                |
| Staging        | Keycloak (`AUTH_PROVIDER=keycloak` in `infra/compose/staging.plain.env`)                          | configured; the repository holds no record of a phone sign-in there (step B16c)             |
| USJ production | Microsoft Entra ID (GoTrue's `azure` provider)                                                    | the compose variables exist; never exercised. Needs USJ's app registration (design 01 §8.4) |

The provider in use is read at start from `get_public_config()`, so changing it needs no app build.

## App sign-in

PKCE in the system browser: `signInWithOAuth`, then `exchangeCodeForSession` (`apps/mobile/src/features/auth/sign-in.ts`). The provider's own tokens are removed from the session before it is kept (`sign-in.test.ts`). The session is encrypted with a fresh AES key per write; the key sits in SecureStore and the ciphertext in AsyncStorage (`apps/mobile/src/lib/large-secure-store.ts`, `large-secure-store.test.ts`). Sign out ends the app's session and location sharing. On a build for the test identity provider it then opens Keycloak's logout page, so another persona can sign in on the same phone (`features/auth/provider-sign-out.ts`, `sign-out-provider.test.ts`); with Microsoft Entra the sign-out stays in the app. No run of this on a phone is recorded.

## The two hooks

Both are PostgreSQL functions in `supabase/migrations/20261112090000_b09_identity_roles_hooks.sql`. They fail closed (`supabase/tests/hooks/`).

| Hook                       | When                            | Checks                                                                                                                                                                                                                   |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `hook_before_user_created` | before an account exists        | allowed provider, tenant id, object id, member (not guest) account, e-mail domain, verified domain owner, no second account for the same tenant and object id, no ban on the identity                                    |
| `hook_custom_access_token` | every token, refreshes included | exactly one identity of an allowed provider; tenant, object id and account again; first sign-in creates the profile; the link must still match; session at most 30 days old; no token while the account is being deleted |

- The allow-lists are database settings (`app.auth_allowed_providers`, `app.auth_allowed_tids`, `app.auth_allowed_email_domains`), written by `infra/scripts/deploy.sh`. An empty list allows nothing.
- A member is identified by tenant id and object id, never by e-mail (`private.identity_links`).
- The before-creation hook reads the provider's claims from `user_metadata.custom_claims`, the one accepted exception to never authorising on user metadata; every token then re-reads `auth.identities`.
- A ban stores a keyed hash of the identity (`private.banned_subjects`). The creation hook refuses a banned identity, and the token hook applies the same rule before first provisioning (B8 in design 08 §5.5; `supabase/tests/hooks/05-hook-before-user-created.test.sql`, `06-hook-custom-access-token.test.sql`, `tools/keycloak/hooks.int.test.ts`), so it cannot open a new account after the old one is gone. **Not built yet (step B40):** ending a banned member's sessions. The database functions refuse the account because of its status (`supabase/migrations/20261220150000_b40_ban.sql`).

The token carries `app_status` and `app_priv` for the user interface only. Functions and policies read roles and status from the tables each time.

## Sessions and step-up

- Refresh rotation is set for the local stack only and not verified on staging. A session ends after 30 days (`GOTRUE_SESSIONS_TIMEBOX=720h` on staging, and rule C5 in the token hook, `06-hook-custom-access-token.test.sql`).
- Only a real provider sign-in records an "SSO time" (`private.session_sso`). `private.assert_recent_sso` reads it: 8 hours for every staff call; a short window (`wallet.step_up_max_age`, or 10 minutes for sanctions) for role changes and sanctions (`46-console-staff.test.sql`, `04-identity-roles.test.sql`, `60-sanction-ban.test.sql`).
- A blocked member, a suspension or a ban takes effect at once because every call re-checks the tables (`private.assert_active_member`, which also refuses a scheduled deletion; `10-private-helpers.test.sql`; the scheduled-deletion refusal also in `80-account-deletion-request.test.sql`).

## Authorisation model

| Layer               | Rule                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roles in PostgreSQL | `anon` gets only `get_public_config()`; `authenticated` reads what row-level security allows and calls granted functions; `service_role` calls `svc` functions |
| Row-level security  | on every table; no client INSERT, UPDATE or DELETE. Cells are listed in `security/rls-matrix.yaml` and tested in pgTAP                                         |
| Functions           | each takes the caller from `auth.uid()` and checks them; listed in `security/rpc-matrix.yaml`                                                                  |
| Member predicates   | `assert_active_member`, `assert_driver` (needs the licence and insurance attestation), ride context for seeing another member                                  |
| Realtime            | private channels with policies per topic ([chapter 08](08-realtime-and-notifications.md))                                                                      |

Staff roles are `moderator` and `admin` (admin includes moderator), in `public.user_roles`. `private.require_staff` checks, in order: the role on an active account, MFA (`aal2` with a verified TOTP factor) unless the database setting `app.staff_mfa_required` is `off`, an SSO less than 8 hours old, and a session that still exists (`20261223830000_b19_staff_session_check.sql`). On staging `demo-reset.sh` gives the two staff personas of the demo data a private password from the host's `STAFF_PERSONA_PASSWORD` and refuses to run without one ([demo reset runbook](../runbooks/demo-reset.md)); no run on the host is recorded. The first admin is made on the host with `infra/scripts/bootstrap-admin.sh`; later grants go through `admin_grant_role`, which refuses self-grants and is audited (`04-identity-roles.test.sql`, `81-audit-catalogue.test.sql`). The member role (student, teacher, staff) is stored for totals only and grants nothing.

## Console sign-in

The server side is built (`require_staff`, `admin_whoami`, `admin_session_start`), and so are the sign-in provider (`apps/console/src/auth/AuthProvider.tsx`) and four pages outside the shell:

| Page                                                          | What it does                                                                                                                                                                                   |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login` (`pages/login/LoginPage.tsx`)                        | one "Sign in with your USJ account" button; the provider comes from `get_public_config()`; `?reason=` shows one of four fixed sentences                                                        |
| `/auth/callback` (`pages/auth-callback/AuthCallbackPage.tsx`) | removes the code from the address bar, exchanges it once, clears the PKCE verifiers, then goes to the Overview, `/no-access` or `/mfa`; a caller without staff access is signed out of the tab |
| `/no-access` (`pages/no-access/NoAccessPage.tsx`)             | one of two fixed sentences (not staff, or a restricted account) and a Sign out button                                                                                                          |
| `/mfa` (`pages/mfa/MfaPage.tsx`)                              | enrols a TOTP authenticator (QR code, or the key) or asks for the code of the one already enrolled, then starts the staff session; the secret is never stored                                  |

The shell pages are behind a route guard (`auth/RequireStaff.tsx`): no session goes to `/login`, a missing second factor to `/mfa`. The top bar shows the staff name and a Sign out button, which ends the tab's session and then goes to the provider's end-session address when one is configured (`components/SignOut.tsx`). Session timers warn after 13 minutes without activity, sign out at 15, and sign out 8 hours after the staff session started (`auth/SessionTimers.tsx`). Tests: `RequireStaff.test.tsx`, `SignOut.test.tsx`, `SessionTimers.test.tsx`. A later read refused with `mfa_required` also sends the member to `/mfa` and keeps the session (`RequireStaff.test.tsx`); the session timers run on that page too (`MfaPage.timers.test.tsx`). A page that fails to load shows the console's own message and a Reload button (`router.chunk.test.tsx`). A second factor is required by default. MFA (TOTP) enrolment and verification are on in the local configuration (`supabase/config.toml`, `[auth.mfa.totp]`); our files do not set them on staging. The pages have component tests (`MfaPage.test.tsx`, `MfaPage.session.test.tsx`); the CI Playwright specs use stand-in sign-in endpoints (`apps/console/e2e/rpc-stub.ts`). A further spec, run by hand and not in CI, signs in on a local stack with a real one-time code (`apps/console/e2e-stack/overview.stack.spec.ts`).

## Account deletion

The database part of the request is built (`request_account_deletion`, `get_deletion_blockers`, `supabase/migrations/20261222410000_b43_account_deletion_request.sql`, `80-account-deletion-request.test.sql`). A request needs a sign-in no older than 10 minutes. At once it cancels the member's trips and seats that have not started, their pending requests, open pins and repeating trips, signs them out and records an audit row; a trip in progress is kept until it is over. The account is then _scheduled_, due ten days after the request: it can start nothing (refusal `account_inactive`, reason `deletion_scheduled`), it has no staff powers, and the last admin who can act cannot request it (`last_admin`). Suspended and banned members can request it too. Completion is built in the database: every ten minutes `private.job_complete_deletions` calls `svc.delete_account`, which in one transaction deletes the profile and the sign-in account and removes the member's entries in the sign-in service's log (`20261224100000_b43_deletion_open_report.sql`, `20261224105000_b43_deletion_job.sql`; `83-delete-account`, `84-delete-account-states`, `85-deletion-job` and `86-deletion-open-report` tests). It never completes before the seventh day after the request, and completes by the tenth (up to ten minutes later) unless a running trip, a seat under a contest, a mark still open to contest, a missing identity link while a report or suspension is open, or a failed attempt holds it. A running suspension, an open report or an open dispute can hold it only until the tenth day; a dispute is then kept without the name, and for a report still open or a suspension still running a one-way code of the identity is kept until the matter ends. The completion does not set the `deleting` state: it is one transaction. The app has no screen that calls the request yet, and the web deletion page is not built. Decided by the project owner on Wed 23 Dec 2026 (the request and the completion follow this, with the holds above; the goodbye message is **not built**, B43): the member's seats and trips are cancelled and the member is signed out at once; a driver in the middle of a trip can finish it; a goodbye message is shown and no e-mail is sent; the deletion is done by day 10; an open dispute is kept without the name; a test-wallet balance does not block it ([decisions log](../decisions-log.md), 23 Dec). What stays after it: the member's name in the frozen evidence of a report, their id in the audit, consent, arrival, trip-change and report records, a dispute without the name, and, while a suspension or an open report or for as long as a ban lasts, a one-way code of the identity (`83-delete-account.test.sql`).
