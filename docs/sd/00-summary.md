# 00 · Summary

> Sources: 08 §24 (chapter 0); 08 §2 (the brief → control matrix, ⚙ by `tools/docs/brief-trace.ts`, 09 §9.3). Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## What this dossier covers

CoUSJ is a closed carpool app for the USJ community, built for the USJ student competition. It has an Expo mobile app (`apps/mobile`), a staff web console (`apps/console`) and a self-hosted Supabase backend (`supabase/`, `infra/`). Every account and record in development, tests and demonstrations is fictitious.

| Item       | State on main at 48c5b2c                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Release    | None. This is a draft against `main`, not against a tagged version                                                                    |
| Local, CI  | Built: Supabase stack with Keycloak standing in for USJ's Microsoft sign-in                                                           |
| Staging    | Deployed on a Google Cloud trial VM ([ADR 0017](../adr/0017-staging-host-and-stack.md)). No security test against it is recorded      |
| Production | Not deployed. Intended for USJ hosting with USJ's Microsoft Entra ID                                                                  |
| Devices    | Controls in the app are proven by unit and component tests. This dossier makes no claim about behaviour on a physical phone or on iOS |

Words used in the tables: **Built** = in the code, with the file or test that shows it. **Partly** = part is built and the rest is named. **Not built** = designed only.

## The brief's security lines

The control behind each identifier is designed in [design 08 §2](../design/08-security-privacy.md). The generator that would fill this table (`tools/docs/brief-trace.ts`) is not built, so the status below was checked by hand against the code.

| ID          | Subject                              | Status    | Evidence or gap                                                                                                                                                                                                                                                                                                        |
| ----------- | ------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-01.1     | SSO is the only way in               | Built     | Compose overrides; `tools/keycloak/gotrue.int.test.ts` refuses e-mail, anonymous and one-time-code sign-in. A check of the live Auth settings is not built ([chapter 4](04-authentication.md))                                                                                                                         |
| BR-01.2     | Membership gate at account creation  | Built     | `supabase/tests/hooks/05-hook-before-user-created.test.sql`, the banned-subject rule included                                                                                                                                                                                                                          |
| BR-01.3     | Re-check at every token              | Built     | `supabase/tests/hooks/06-hook-custom-access-token.test.sql`                                                                                                                                                                                                                                                            |
| BR-01.4     | System browser and PKCE              | Built     | `apps/mobile/src/features/auth/sign-in.ts`; the wrong-verifier test in `gotrue.int.test.ts`. Not checked on a device here                                                                                                                                                                                              |
| BR-01.5     | Identity keyed on tenant and object  | Built     | `private.identity_links`; hook tests                                                                                                                                                                                                                                                                                   |
| BR-01.6     | Session rules                        | Partly    | 1 h tokens and 30-day limit; refresh rotation is set for the local stack only and not verified on staging. No "sign out everywhere"; suspension and ban do not end sessions; account deletion can be requested in the database but is never completed (B43)                                                            |
| BR-02.1     | No anonymous access                  | Partly    | Grants and RLS tested (`supabase/tests/database/09-member-places.test.sql`). The design's "GraphQL disabled" is not applied ([chapter 5](05-authorization.md))                                                                                                                                                         |
| BR-02.2     | Rights by role                       | Built     | `user_roles`, `private.require_staff` (`04-identity-roles.test.sql`, `46-console-staff.test.sql`)                                                                                                                                                                                                                      |
| BR-02.3–2.5 | Object, field and function checks    | Built     | `security/rls-matrix.yaml`, `security/rpc-matrix.yaml`, generated pgTAP                                                                                                                                                                                                                                                |
| BR-02.6     | Suspension and ban enforced          | Built     | Refused in the RPCs (`56-sanctions-suspend.test.sql`, `60-sanction-ban.test.sql`); sessions themselves are not ended                                                                                                                                                                                                   |
| BR-03.1     | TLS                                  | Partly    | `infra/caddy/Caddyfile.tmpl` (HTTPS, HSTS). No TLS scan is recorded                                                                                                                                                                                                                                                    |
| BR-03.2     | App refuses cleartext                | Built     | `tools/checks/cleartext-guard.ts`, `tools/checks/native-guard.ts`                                                                                                                                                                                                                                                      |
| BR-03.3–3.4 | Secure Realtime; nothing in URLs     | Partly    | Access logs drop the query string (`Caddyfile.tmpl`). The log search on a deployed host is not built                                                                                                                                                                                                                   |
| BR-04.1–4.2 | Data inventory and data minimisation | Partly    | `docs/data-inventory.yaml` with `security/inventory-check.ts`. No automated forbidden-column test                                                                                                                                                                                                                      |
| BR-04.3–4.4 | No trackers; minimal IdP scopes      | Built     | App and console `package.json`; `openid profile email` (`sign-in.ts`). No scanner report of trackers exists                                                                                                                                                                                                            |
| BR-04.5     | Automatic retention                  | Partly    | `private.job_privacy_retention` covers exports, technical rows, chats and the 12-month removal of member ids from trips (`78-`, `81-`, `82-retention` tests). Coordinate deletion and the other purges are not built                                                                                                   |
| BR-05.1     | Addresses protected                  | Partly    | Scoped search and stop areas built. Coarsening 30 days after a trip is not built                                                                                                                                                                                                                                       |
| BR-05.2–5.3 | Identifiers and trip data            | Built     | RLS and RPC outputs. An admin (not a member) sees a member's e-mail on the audited detail page                                                                                                                                                                                                                         |
| BR-05.4     | Message history                      | Partly    | Participants, and staff only through a report (its frozen evidence, or its attached conversation with a reason and an audit row; `81-report-conversation.test.sql`); deleted 30 days after the trip unless a report or contest holds it (`81-retention-chat.test.sql`). The log search for message bodies is not built |
| BR-05.5     | Live positions never stored          | Built     | No coordinate column (`48-live-sessions.test.sql`); the search of every log after a full trip is not run ([chapter 10](10-live-location-and-arrival.md))                                                                                                                                                               |
| BR-05.6–5.7 | Storage on device and at rest        | Partly    | `apps/mobile/src/lib/large-secure-store.ts`; `infra/scripts/backup.sh`; a restore drill on the local stack (`evidence/steps/b17/restore-drill-local.md`). No device inspection and no recorded backup run on the host                                                                                                  |
| BR-06.1     | No phone numbers exposed             | Built     | No phone field in the schema (`docs/data-inventory.yaml`; `supabase/tests/database/32-profile.test.sql`)                                                                                                                                                                                                               |
| BR-06.2     | Chat tip when a number is typed      | Built     | A tip under the composer; nothing is blocked, sent or stored (`apps/mobile/src/features/chat/phone-tip.ts`, `__tests__/phone-tip.test.ts`). Not checked on a device                                                                                                                                                    |
| BR-07.1–7.3 | Location with consent                | Built     | `record_consent`, the publish and start RPCs (`50-privacy-consents.test.sql`, `19-publish-trip.test.sql`, `48-live-sessions.test.sql`), `native-guard`. Device prompts not evidenced here                                                                                                                              |
| BR-08.1–8.3 | Fictitious data only                 | Built     | `supabase/seed/`, `infra/keycloak/`, `security/gitleaks.toml`                                                                                                                                                                                                                                                          |
| BR-08.4     | Mock wallet                          | Not built | The wallet (extra 6) does not exist                                                                                                                                                                                                                                                                                    |
| BR-09       | Secure development                   | Partly    | CI security checks ([chapter 14](14-supply-chain-and-sdlc.md)) and a local test WAF (`infra/waf/`). Container, dynamic, mobile and TLS scans are not built; an SBOM is made by hand with `pnpm sbom`                                                                                                                   |
| BR-10       | Common vulnerabilities               | Partly    | [Chapter 8](08-application-security.md). Attack tests for sign-in and access, and in part for limits, injection and malformed requests, run on the local stack and in CI (`security/pt-coverage.yaml`, `tools/pentest/`). The self-run penetration test has not been done                                              |
| BR-11.1     | Description of the measures          | Partly    | This dossier, in draft                                                                                                                                                                                                                                                                                                 |
| BR-12.1     | USJ security validation              | Partly    | `SECURITY.md`, [known issues](known-issues.md). No test window or retest yet                                                                                                                                                                                                                                           |

The brief's other security lines (chat, notifications, reports, profiles, open source, source delivery) and the addendum's rows (ADD-SEC, ADD-SEC-IP, ADD-SEC-WAF, ADD-SEC-DP) are in [design 08 §2.2](../design/08-security-privacy.md). Reports and moderation are built. The WAF compatibility lane is partly built (a local test WAF in front of a stand-in API or the real local stack, run by hand; `infra/waf/`); compatibility with USJ’s WAF is not shown ([annex I](annex-i-waf-integration-summary.md)).

## Evidence

| Evidence                        | Where                                                  |
| ------------------------------- | ------------------------------------------------------ |
| Database and hook tests (pgTAP) | `supabase/tests/`                                      |
| Access matrices                 | `security/rls-matrix.yaml`, `security/rpc-matrix.yaml` |
| Sign-in and Realtime tests      | `tools/keycloak/`, `tools/realtime/`                   |
| CI definition                   | `.github/workflows/pr-checks.yml`, `nightly.yml`       |
| Step records and notes          | `evidence/steps/`, `docs/decisions-log.md`             |
| Attack tests (local stack)      | `security/pt-coverage.yaml`, `tools/pentest/`          |
| Penetration-test evidence       | None yet                                               |

## How to re-run the checks

The one command the design names, `pnpm security:all`, runs the local security tools and writes a dated report (`tools/security/all.ts`; B50 part 1). Trivy is not in it yet, and native-guard is left to CI. The checks can also be run one by one, with the local stack running (`pnpm dev:up`):

| Command                            | Checks                                         |
| ---------------------------------- | ---------------------------------------------- |
| `pnpm db:test`                     | pgTAP, including hooks and the access matrices |
| `pnpm idp:test`                    | Sign-in against Keycloak and the hooks         |
| `pnpm int:test`                    | Realtime topics and integration cases          |
| `pnpm functions:test`              | Edge Functions                                 |
| `node security/matrix-coverage.ts` | Every table and function is in a matrix        |
| `node security/inventory-check.ts` | Every column has an inventory entry            |
| `pnpm verify`                      | The whole CI suite locally                     |

TODO(docs): generated brief status, the security:all evidence pack and versions, B106.
