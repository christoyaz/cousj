# 07 · Communications, storage and secrets

> Sources: 08 §24 (chapter 7); 08 §16 (§16.6), §17. Written at: B106 (`BUILD-STEPS.md` B51 lists chapters 0–6 and 8–16; B106 adds WAF compatibility, USJ's security mechanisms and the B99 results).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Transport

- The edge is Caddy (`infra/caddy/Caddyfile.tmpl`). By default it gets certificates by ACME; it can instead use supplied certificate files, or sit behind a device that ends TLS (`EDGE_TLS_MODE` = `acme`, `files`, `http`). TLS versions and ciphers are Caddy's defaults; the configuration does not set them.
- Studio and the database's management paths are not routed; other paths answer 404. The stack's published ports are checked in CI (`tools/checks/compose-guard.ts`).
- The staging and production app builds allow no cleartext HTTP (`tools/checks/cleartext-guard.ts`, `native-guard.ts`). Only the development build has a LAN exception.
- testssl graded the four staging names A+ on 31 Dec 2026, with no HIGH or CRITICAL finding ([chapter 16](16-security-testing-and-evidence.md#results)); the design's target is A (PT-NET-01). The app's refusal of an intercepted connection (PT-NET-02) has not been run (B99).

## Response headers

| Site                               | Headers set                                                                                                                                                                                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API, tiles, www, identity provider | HSTS (1 year, subdomains), `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (no geolocation, camera, microphone); `Server` removed                                                                                               |
| Console                            | The above, plus COOP and CORP `same-origin`, `X-Robots-Tag`, `no-store` on HTML, and a CSP with `default-src 'none'`, scripts from self, a per-request style nonce, connections to the API only, no framing (`infra/caddy/sites/console.caddy`) |

Tests: `tools/checks/caddyfile.test.ts`, `console-site.test.ts`, and the Playwright header check on the local console.

## Edge limits and logs

- Per-address limits at the edge for Auth, Realtime and the rest of the API (30, 60 and 600 a minute on staging, `infra/compose/staging.plain.env`). Body limit 6 MB, 64 KiB for JSON calls. Header and body read time-outs.
- The access log masks client addresses, removes the whole query string and drops credential headers. It is kept at most 14 days.

## WAF compatibility and USJ's security mechanisms

**Compatibility with USJ’s WAF is not yet shown.** The test WAF lane is partly built (B50a parts 1 and 2): Caddy with Coraza and the OWASP CRS 4.25.3 in front of the edge configuration, with a stand-in for the API (`pnpm waf:test`, `tools/waf/lane.int.test.ts`) or in front of the real local stack (`infra/waf/docker-compose.stack.yml`), run by hand or by the weekly `waf-lane` workflow ([ADR 0026](../adr/0026-test-waf.md)). It blocks when set to block (the default only logs), and its scoped exclusions are in `infra/waf/cousj-exclusions.conf`. Coraza does not inspect WebSocket frames. The workflow is not a required check. The runs are in the table below. Not built or not shown: the `waf-*` staging names, any run on staging, the app and console screens through the WAF, the WebSocket cases (PT-WAF-05, PT-WS-01) and PT-EDGE-01 against a server. USJ’s WAF product is unknown; "F5" is an inference (08 §16.6), and compatibility with it can only be claimed after STI tests it.

| Date (2026)   | Where                                                                                                                                                                                                             | Mode, blocking paranoia | Result                                                                                                                                      | Record                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 23 Dec        | developer machine, in front of the local stack                                                                                                                                                                    | detection, 2            | integration (91) and sign-in (81) tests passed; the only matches were one test's `text/plain` call                                          | [Annex J](annex-j-security-test-plan.md)                                         |
| 24 Dec        | same                                                                                                                                                                                                              | blocking, 1 and 2       | both suites passed; one call blocked each time (that test call)                                                                             | same                                                                             |
| 24 Dec        | `pnpm waf:test`, stand-in API                                                                                                                                                                                     | detection and blocking  | 26 of 26 lane tests passed                                                                                                                  | [evidence/waf/2026-12-24](../../evidence/waf/2026-12-24/README.md)               |
| 24 and 26 Dec | `waf-lane` run [51687195692](https://github.com/christoyaz/cousj/actions/runs/51687195692) (pull request) and scheduled run [51986943698](https://github.com/christoyaz/cousj/actions/runs/51986943698) on `main` | detection, 2            | first passed; second **failed**: 3 integration tests, because the edge replaced an `Accept` header in one test case (test fixed in PR 1247) | [triage](../../evidence/security/b50a-waf-triage-2026-12-26.md)                  |
| 27 Dec        | `waf-lane` runs [52091498873](https://github.com/christoyaz/cousj/actions/runs/52091498873) and [52091512412](https://github.com/christoyaz/cousj/actions/runs/52091512412)                                       | detection               | passed, not clean: rule 931130 matched the source link of a price call and a rate call, excluded since                                      | [comment](https://github.com/christoyaz/cousj/pull/1279#issuecomment-8121560895) |
| 28 Dec        | `waf-lane` runs [52258061022](https://github.com/christoyaz/cousj/actions/runs/52258061022) and [52258112831](https://github.com/christoyaz/cousj/actions/runs/52258112831)                                       | detection               | passed; no 931130 on a price or rate call and no 943120                                                                                     | [comment](https://github.com/christoyaz/cousj/pull/1279#issuecomment-8145607327) |
| 28 Dec        | developer machine, local stack                                                                                                                                                                                    | detection, 1            | integration (278) and sign-in tests passed                                                                                                  | [evidence/waf/2026-12-28](../../evidence/waf/2026-12-28/README.md)               |
| 28 Dec        | same, the suites again                                                                                                                                                                                            | **blocking**, 2         | sign-in 85 of 85 passed; integration **242 passed, 34 failed, 2 skipped**                                                                   | same                                                                             |

The 34 failures of 28 Dec are all in attack test files (`tools/pentest/`: authorisation, object properties, errors, injection, price, deletion); the other 25 files passed. Most come from attack strings, broken bodies or direct table writes, where a test expects the API's own answer and gets the WAF's refusal. **Not every failure was read**, and the 2 skipped Storage checks did not run in blocking mode. All of this was local or on a CI runner: nothing ran on staging or in front of USJ's WAF.

Already in place: the edge can trust a named front proxy for the client address (`TRUSTED_PROXY_CIDRS`); the app turns a block page or other non-JSON answer into the error `edge_blocked` (`apps/mobile/src/features/pin/pin-check.ts` and others); no server rule depends on a WAF.

| USJ mechanism                         | How CoUSJ is designed to fit (08 §16.6)                           | State                                                          |
| ------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| WAF                                   | Narrow, recorded exclusions; no JavaScript challenge on API hosts | Local lane only; [Annex I](annex-i-waf-integration-summary.md) |
| Reverse proxy and HARICA certificates | `files` or `http` TLS mode, trusted proxy list                    | Modes configured; not tried with STI                           |
| Entra ID policies (MFA)               | Sign-in only through USJ's tenant                                 | Not tried: a test identity provider stands in                  |
| Egress firewall                       | A short list of outbound hosts (01 §5.5)                          | Checklist owed (DG)                                            |
| SIEM                                  | Logs without personal data                                        | Forwarding not built                                           |
| Backup and data-protection policies   | [Chapter 6](06-personal-data-protection.md)                       | No DPO approval is recorded                                    |

TODO(docs): the WAF claim, after the lane runs against staging in blocking mode (B50a, B99).

## Storage on the device

| Item                                                      | Where                                                                                                                                                                                                                      |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session                                                   | AES-256-GCM ciphertext in AsyncStorage; the key in Keychain or Keystore, this device only, when unlocked. Identity-provider tokens are removed before storage (`apps/mobile/src/lib/large-secure-store.ts`, `supabase.ts`) |
| Account state (status, onboarded, driver attested, time)  | Plain AsyncStorage (`features/boot/account-cache.ts`). Sign-out does not clear it yet.                                                                                                                                     |
| Preferences (navigation app, pin tip, map-location asked) | Plain AsyncStorage; no personal content                                                                                                                                                                                    |
| Data export copy                                          | Temporary ZIP in the app cache while it is shared; removed as described in [chapter 6](06-personal-data-protection.md#export) (`apps/mobile/src/lib/export-file.ts`)                                                       |
| Live positions                                            | Not stored                                                                                                                                                                                                                 |
| Android backup                                            | Off (`allowBackup: false`)                                                                                                                                                                                                 |
| Console                                                   | Session in memory; only the PKCE verifier in `sessionStorage` (`apps/console/src/auth/consoleAuthStorage.ts`)                                                                                                              |

Not inspected on a device or emulator file system (PT-MOB-03, B99). iOS behaviour is not verified.

## Server storage and backups

- Data sits in Postgres and the Storage files on the host. Export files are in a private bucket. Profile photos (extra X1, switched off) are in a private `avatars` bucket with no client policy, reached only through 10-minute links. Encryption at rest of the host disk is the host provider's or STI's; the project configures none.
- `infra/scripts/backup.sh` dumps the database and the storage folder into a **restic repository (encrypted)** in Azure Blob storage, keeps 7 daily and 4 weekly snapshots, and checks a sample weekly; `restore.sh` and `restore-drill.sh` restore it (ADR 0021, [runbook](../runbooks/backups.md)). The data export files are left out of the copy, so no snapshot taken after the release with this change is deployed holds them; older snapshots may hold export files until retention drops them (about 28 days).
- Each deploy also writes a database dump to the host's own disk (owner-only file, the last 5 kept; `infra/scripts/deploy.sh`). The project does not encrypt these dumps.
- A restore drill on the local stack is recorded (`pnpm drill:restore`, `evidence/steps/b17/restore-drill-local.md`): database only, fictitious data. The first scheduled staging backup that passed ran on 24 Dec 2026 at 00:30 UTC, as reported by the project owner (decisions log; no output of that run is kept in the repository). No restore on the host, and no restore of the storage files, is recorded.

## Secrets

Rules: no secret in the repository or in the app. The app holds only the publishable key and public addresses. gitleaks runs before each commit, on each pull request and nightly over the whole history. `.env.example` files list names only.

| Secret (name)                                                                                                     | Where it lives                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`, `JWT_SECRET`, `JWT_KEYS`, `SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY` and the other stack keys | Host environment file, made by `infra/scripts/env-assemble.sh`                            |
| `INTERNAL_FUNCTIONS_SECRET`, `BAN_HASH_KEY`, `OPS_HEALTH_TOKEN`                                                   | Host environment file (the first two also in the database Vault; the last also in GitHub) |
| `KEYCLOAK_SECRET`, `KC_BOOTSTRAP_ADMIN_PASSWORD` (test identity provider); `AZURE_SECRET` (Entra, when used)      | Host environment file                                                                     |
| `EXPO_ACCESS_TOKEN`; Firebase file and FCM key                                                                    | Host; Expo's credential store ([runbook](../runbooks/push-credentials.md))                |
| `STAFF_PERSONA_PASSWORD` (the two fictitious staff accounts of the test identity provider)                        | Host environment file; set on the accounts by `infra/scripts/demo-reset.sh`               |
| `DUCKDNS_TOKEN`, `RESTIC_PASSWORD`, `AZURE_ACCOUNT_SAS` or `AZURE_ACCOUNT_KEY`                                    | Host environment file                                                                     |
| `STAGING_SSH_KEY`, `STAGING_HOST`, `STAGING_KNOWN_HOSTS`, `LAND_APP_PRIVATE_KEY`, `CODEMAGIC_API_TOKEN`           | GitHub secrets                                                                            |
| `EXPO_TOKEN` (starts an Android build)                                                                            | GitHub environment `eas-build` (`tools/ci/eas-build.test.ts`)                             |
| Android signing key                                                                                               | Managed by Expo's build service ([runbook](../runbooks/eas-keystores.md))                 |

The deploy key runs one forced command on the host, which accepts only a commit of `main` or one of a few fixed requests (console rollback, test push, map data) (ADR 0020; `infra/scripts/deploy.sh`, `tools/checks/host-scripts.test.ts`).

**Rotation:** the runbook [RB-03](../runbooks/rotation.md) has never been run. The design's periods and handover owners are 08 §17.1; rotate everything at once if CI may be compromised (08 §17.2).

## Deliberately not done

- **No certificate pinning.** Certificates rotate outside the app's control, and a wrong pin locks every user out until a store update. Behind USJ's WAF the app would see the WAF's certificate. Revisit if STI commits to a certificate authority and to announcing changes (08 §16.4). The app relies on the platform's certificate checks.
- **No root or jailbreak detection and no anti-tamper.** Rules are enforced by the server, so a modified phone gains nothing a raw HTTP client would not; detection is bypassable and gives false positives.
