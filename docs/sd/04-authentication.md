# 04 · Authentication

> Sources: 08 §24 (chapter 4); 08 §5. Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Identity provider

There is one way in: OpenID Connect single sign-on. E-mail and password, phone, one-time code, magic link, and anonymous sign-in are off (`infra/compose/docker-compose.cousj.yml`, `supabase/config.toml`). Manual identity linking is set off for the local stack only (`supabase/config.toml`); staging keeps the Auth service's default, and the token hook still refuses any account that does not have exactly one identity. `tools/keycloak/gotrue.int.test.ts` shows e-mail sign-up, anonymous sign-in and one-time codes refused on the local stack.

| Environment        | Provider                                                               |
| ------------------ | ---------------------------------------------------------------------- |
| local, CI, staging | Keycloak realm `usj-dev`, fictitious users                             |
| production         | Microsoft Entra ID, **single tenant** (USJ). Designed; never connected |

No real USJ account or tenant has been used. The Entra path is covered by test fixtures shaped like Entra claims, not by a real Entra sign-in. The app registration in USJ's directory is STI's to create.

After each deploy, `smoke.sh` reads the host's public Auth settings and fails unless only that environment's providers are on and e-mail, phone, anonymous, SAML, passkeys and auto-confirm are off (`tools/checks/host-scripts.test.ts`). It does not read back token or session lifetimes. No run on a host is quoted here. `preflight.sh` also refuses a production configuration that enables Keycloak or a provider other than `azure`.

## Claims contract

| Claim                       | Use                                                                   |
| --------------------------- | --------------------------------------------------------------------- |
| `tid`                       | Tenant gate; half of the identity key                                 |
| `oid`                       | Other half of the identity key                                        |
| `acct`                      | Must be 0 (member); a guest is refused                                |
| `xms_edov`                  | Must be true (verified e-mail domain)                                 |
| e-mail domain               | Allow-list, checked when the account is created and first provisioned |
| name, given and family name | Display name, not editable by the member                              |
| `roles`                     | Member role for console totals only; grants nothing                   |

Scopes requested: `openid profile email`. No Microsoft Graph permission and no `offline_access`. Authorization never reads the e-mail, domain or user-editable metadata.

## The two hooks

Both are database functions that only the Auth service may execute, and both refuse on any error (`supabase/migrations/20261112090000_b09_identity_roles_hooks.sql`).

**Before User Created** decides whether an account may exist.

| Rule  | Check                                        | State                                                                    |
| ----- | -------------------------------------------- | ------------------------------------------------------------------------ |
| B1    | Provider allowed in this environment         | Built                                                                    |
| B2    | No more than one identity                    | Built                                                                    |
| B3–B5 | Tenant allowed; object id valid; not a guest | Built                                                                    |
| B6–B7 | Allowed e-mail domain; verified domain       | Built                                                                    |
| B8    | Identity not under an active ban             | Refused when the account is created, and again before first provisioning |
| B9    | No other account already holds this identity | Built                                                                    |

At this stage the provider's claims arrive in the event's user metadata, before any member could have edited them; every later token re-reads them from the stored identity.

**Custom Access Token** runs on every token, refreshes included: exactly one identity of an allowed provider; tenant, object id and member flag again; on first login, the domain checks again and then provisioning, otherwise the stored link must match; the session is at most 30 days old; no token for an account being deleted; the time of an identity-provider sign-in is recorded. It adds `app_status` and `app_priv` for the interface only: the database reads roles live.

Tests: `supabase/tests/hooks/`, `tools/keycloak/hooks.int.test.ts`. The allow-lists are database settings set by `infra/scripts/deploy.sh` (and by `tools/keycloak/auth-gucs.ts` locally); an empty list allows nothing.

## Sign-in flow and PKCE

1. The app has one sign-in action. It opens the system browser's authentication session, never a web view.
2. Authorization code with PKCE (S256); the verifier stays in the app's encrypted storage.
3. The callback is read for `code` or `error` only (`packages/schemas/src/auth-callback.ts`); a wrong verifier is refused.
4. A refused account gets one generic message with no reason.

Redirect addresses are exact values with a different scheme per build. Claimed HTTPS links on a USJ domain are a production step that is not built. The console uses the same PKCE flow (`apps/console/src/auth/AuthProvider.tsx`), with a `/login` page and an `/auth/callback` page that takes the code out of the address bar, exchanges it once and clears the verifiers whatever happens (tests beside the pages in `apps/console/src/pages/`). `/no-access` and the second-factor page `/mfa` are built, and the other pages open only to a started staff session (`apps/console/src/auth/RequireStaff.tsx`); a read the server refuses with `mfa_required` leads to `/mfa` and keeps the session (`RequireStaff.test.tsx`); the top bar’s Sign out ends the tab’s session and then opens the provider’s end-session address when one is configured (`components/SignOut.test.tsx`). These are component and stand-in browser tests (step B19). A Playwright spec also signs in to the built console on a local stack with a real one-time code (`apps/console/e2e-stack/overview.stack.spec.ts`; run in CI after the demo reset).

## Tokens on the device

| Where   | What is done                                                                                                                                                                      |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App     | Session encrypted with AES; the key is in the platform secure store (this device only, when unlocked); ciphertext in app storage (`large-secure-store.ts`). Android backup is off |
| Console | Session in memory only; only the PKCE verifier goes to session storage (`consoleAuthStorage.ts`)                                                                                  |
| Both    | The identity provider's own tokens are removed before storage (tests in both apps)                                                                                                |

These are proven by unit tests. No inspection of a real device is recorded.

## Session rules

| Rule                   | Value and enforcement                                                                                                                                                                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Access token           | 1 hour                                                                                                                                                                                                                                                                                                                                           |
| Refresh token          | Local stack: rotated, 10-second reuse window (`supabase/config.toml`). Staging files set neither value, so the Auth service's defaults apply (not verified)                                                                                                                                                                                      |
| Absolute session       | 30 days: the token hook (`06-hook-custom-access-token.test.sql`), plus the Auth time-box set for the deployed stack (not read back from the host)                                                                                                                                                                                                |
| Staff calls            | A sign-in in that session within 8 hours, checked by the server (`private.require_staff`)                                                                                                                                                                                                                                                        |
| Console time-outs      | Sign-out after 15 minutes without a click or key (warning at 13) and 8 hours after the staff session starts (`SessionTimers.tsx`, component tests)                                                                                                                                                                                               |
| Sign out               | Ends the session on this phone, stops position sharing, unregisters the push token and asks the server to end that session, on a best-effort basis (`sign-out-here.ts`)                                                                                                                                                                          |
| Sign out everywhere    | **Not built**, by decision (decisions log, 27 Nov 2026). The Auth service’s global sign-out is exercised by `tools/pentest/sess/pt-sess.int.test.ts`                                                                                                                                                                                             |
| End on suspension, ban | The sessions end with the sanction; an access token already issued lives up to an hour and searching, publishing, requesting a seat and sending a message refuse a suspended or banned account by its status; some calls stay open to it, such as asking for one's own data export (`security/rpc-matrix.yaml` says which, function by function) |

**Shared phones.** On the test server, Sign out also opens Keycloak's logout page after the phone has signed out, and the person confirms it there (B47; tested, not yet seen on a device). With no network, or if the page is left without confirming, and with Microsoft Entra, the provider's session stays in the phone's browser. Sign out should not be relied on to protect a shared phone.

## Step-up

Sensitive staff actions (granting or removing roles, bans and lifting them, wallet and `auth.*` settings) need a sign-in of the current session that is at most 10 minutes old (`private.assert_recent_sso`). The check measures the time of the last identity-provider sign-in. The app's account-deletion screen asks the provider to ask for the password again (`prompt=login`, `max_age=0`, `apps/mobile/src/features/auth/sign-in.ts`); Keycloak was seen asking again for either parameter on 28 Nov 2026 (`tools/keycloak/select-account.int.test.ts`); the test realm now always asks, so the current test cannot isolate it. Entra and a device are not tested, and the console does not ask (step B19). The account deletion request requires the same recent sign-in, which the app's delete screen asks for when needed; withdrawal waits for the wallet.

Staff also need a second factor: the server requires an `aal2` session unless the database owner turns the setting off. The console's `/mfa` page enrols a TOTP authenticator or checks it (`apps/console/src/pages/mfa/`, component tests). TOTP enrolment and verification are on in the local configuration (`supabase/config.toml`), and the spec above enrols and verifies a code on that stack. No sign-in on a host is recorded.

## Leavers

When USJ disables an account, the identity provider refuses the next sign-in; the 30-day limit forces one. There is no directory synchronisation.

## Tenant confusion and account linking

| Risk                                 | Control                                                            |
| ------------------------------------ | ------------------------------------------------------------------ |
| Look-alike tenant or domain          | Tenant id pinned in both hooks; domain allow-list                  |
| Guest in the USJ tenant              | `acct` must be 0                                                   |
| Token grant that skips the code flow | The app does not use it; the token hook re-checks tenant           |
| Two identities merged by e-mail      | Refused: exactly one identity, matching the stored link            |
| E-mail changed                       | Account keyed on tenant and object id                              |
| New app registration in production   | Would lock members out: keep the client id, rotate only the secret |

TODO(docs): a real Entra sign-in once STI registers the app.
