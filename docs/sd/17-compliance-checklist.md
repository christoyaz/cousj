# 17 · Compliance checklist

> Sources: 08 §24 (chapter 17); 08 §1. Written at: B106 (`BUILD-STEPS.md` B51 lists chapters 0–6 and 8–16).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

Targets ([08 §1](../design/08-security-privacy.md)): OWASP ASVS 5.0 (L1; L2 for V6, V7, V8, V10 and listed items) for the API and console; MASVS 2.1 MAS-L1 plus MAS-P for the app.

**No ASVS or MASVS verification has been carried out.** This is a self-reported status by control group, not a requirement-by-requirement result, and no row is marked "pass". "Built" means code and an automated test exist on `main`.

TODO(docs): the generated per-requirement rows with pass, N/A or planned and evidence links (B106).

## ASVS 5.0

| Chapter                            | State              | Evidence or gap                                                                                                                                                                                                                                                            |
| ---------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1 Encoding and sanitisation       | Partial            | parameterised database functions, `tools/checks/sql-conventions.ts`; injection and XSS attack cases partly covered (`security/pt-coverage.yaml`); no scanner pass                                                                                                          |
| V2 Validation and business logic   | Built in part      | constraints, state-transition checks, rate limits, race tests (`tools/races/`); not every 08 §14 limit exists                                                                                                                                                              |
| V3 Web frontend                    | Built in part      | console headers and CSP (`infra/caddy/sites/console.caddy`, `tools/checks/console-site.test.ts`)                                                                                                                                                                           |
| V4 API and web service             | Partial            | TLS-only public edge in configuration; no method or content-type test                                                                                                                                                                                                      |
| V5 File handling                   | Not applicable yet | no member file upload on `main`; data export files only                                                                                                                                                                                                                    |
| V6 Authentication (L2)             | Partial            | single sign-on only, database sign-in hooks (`supabase/tests/hooks/`); staff MFA checked in the database, enrolment page with component tests and a real-sign-in spec run by hand on the local stack, not in CI; no sign-in on a host recorded; USJ's tenant not connected |
| V7 Session management (L2)         | Partial            | refresh rotation (local stack only; staging defaults not verified), 30-day re-sign-in, 8-hour staff sign-in age; console idle time-out built (component tests); token revocation not built                                                                                 |
| V8 Authorization (L2)              | Built              | RLS and RPC matrix with generated tests, attack tests (`security/pt-coverage.yaml`); chapter [05](05-authorization.md)                                                                                                                                                     |
| V9 Self-contained tokens           | Partial            | platform tokens (ES256 on the host) validated by the platform; the refusal of an expired token is tested (`tools/pentest/sess/pt-sess.int.test.ts`), and a 4xx for a malformed token and an altered signature (`tools/pentest/err/pt-err.int.test.ts`)                     |
| V10 OAuth and OIDC (L2)            | Built in part      | code flow with PKCE (`apps/mobile/src/features/auth/`, `apps/console/src/auth/`)                                                                                                                                                                                           |
| V11 Cryptography                   | Partial            | platform primitives only; no review done                                                                                                                                                                                                                                   |
| V12 Secure communication           | Partial            | Caddy TLS and HSTS in configuration; `testssl` not run (B50)                                                                                                                                                                                                               |
| V13 Configuration                  | Built in part      | secret scanning, environment checks, pinned images; chapter [14](14-supply-chain-and-sdlc.md), [Annex D](annex-d-hardened-configuration.md)                                                                                                                                |
| V14 Data protection                | Partial            | data inventory checked in CI; several retention jobs not built; account deletion has no screen                                                                                                                                                                             |
| V15 Secure coding and architecture | Built in part      | remediation times, dependency rules; an SBOM by hand only (chapter 14)                                                                                                                                                                                                     |
| V16 Logging and error handling     | Partial            | chapter [15](15-logging-audit-and-incident-response.md); no log test                                                                                                                                                                                                       |
| V17 WebRTC                         | N/A                | no calls                                                                                                                                                                                                                                                                   |
| V4.3 GraphQL                       | Open               | the product does not use GraphQL, but its schema is still in the exposed list (chapter 05)                                                                                                                                                                                 |

## MASVS 2.1 (MAS-L1 plus MAS-P)

| Control       | State           | Evidence or gap                                                                                                                         |
| ------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| STORAGE-1     | Built           | `apps/mobile/src/lib/large-secure-store.ts`; not inspected on a device                                                                  |
| STORAGE-2     | Partial         | generic push texts, Android backup off (`app.config.ts`); no log check                                                                  |
| CRYPTO-1, 2   | Partial         | platform cryptography; no MobSF run                                                                                                     |
| AUTH-1        | Built           | system browser with PKCE, server-side authorisation                                                                                     |
| AUTH-2        | N/A             | no local biometric gate                                                                                                                 |
| AUTH-3        | Partial         | step-up for staff high-risk actions; deletion has it in the database (no screen), withdrawal is not built                               |
| NETWORK-1     | Built in config | `tools/checks/cleartext-guard.ts`; no TLS scan                                                                                          |
| NETWORK-2     | Excluded        | certificate pinning is out of MAS-L1 (08 §16.4)                                                                                         |
| PLATFORM-1, 2 | Partial         | deep links validated in code, no WebView for sign-in or legal texts; no fuzzing or MobSF run                                            |
| PLATFORM-3    | Partial         | no phone numbers; generic notifications                                                                                                 |
| CODE-1        | Partial         | minimum OS versions set in `app.config.ts`; no test checks them                                                                         |
| CODE-2        | Partial         | `app.min_version` gate (`features/boot`); ships as 0.0.0, so it blocks no version until an admin sets it                                |
| CODE-3, 4     | Built           | dependency scanning in CI; schema validation of server answers                                                                          |
| PRIVACY-1, 2  | Built in part   | foreground-only location guards, no trackers                                                                                            |
| PRIVACY-3, 4  | Partial         | consents, export, chat and 12-month retention, and deletion in the database built; the deletion screen and the other retention jobs not |
| RESILIENCE    | Excluded        | outside MAS-L1 (08 §16.4)                                                                                                               |

iOS behaviour is not claimed: iOS evidence comes only from simulator runs.
