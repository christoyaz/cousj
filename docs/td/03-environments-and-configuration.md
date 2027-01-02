# 03 · Environments and configuration

> Sources: design 01 §5–§7. Written at: B22 (v1, at the G-F gate), B51 (core), B105 (complete). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

Every variable named in a committed `.env.example` is listed in the generated [configuration reference](../generated/config-reference.md). Values are never committed.

## Environments

| Environment | What runs                                                                                                                     | Sign-in                                                             | State on main                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------- |
| Local       | Supabase CLI stack and a Keycloak container                                                                                   | Keycloak realm `usj-dev`, fictitious personas                       | Built                                   |
| CI          | The same stack, started on the runner                                                                                         | Keycloak                                                            | Built (`.github/workflows`)             |
| Staging     | `infra/compose` on one Google Cloud trial VM, `cousj-staging.duckdns.org` ([ADR 0017](../adr/0017-staging-host-and-stack.md)) | Keycloak                                                            | Host scripts and automatic deploy built |
| Production  | The same compose files at USJ                                                                                                 | USJ's Microsoft Entra, registered by the university's IT department | Not built, never deployed               |

Staging is deployed by [`deploy-staging`](../../.github/workflows/deploy-staging.yml), whose script runs its smoke checks on the host and rolls back when one fails (run 53192807135 of 1 Jan 2027 passed). An iPhone simulator signed a demo member in against it on 28 Dec 2026 ([issue 74](https://github.com/christoyaz/cousj/issues/74)); no record shows what a real phone did there. The first scheduled staging backup that passed ran on 24 Dec 2026 at 00:30 UTC, as reported by the project owner (decisions log, 24 Dec 2026). The earlier failed deploys and their fixes are recorded in the step B16c pull requests.

## Local development

| Item               | Value                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Toolchain          | Node 24, pnpm 11 (`package.json`), Supabase CLI pinned in `package.json`, Docker                                          |
| Start, stop, check | `pnpm dev:up`, `pnpm dev:down`, `pnpm dev:doctor`                                                                         |
| Database           | `pnpm db:reset`; demo data with `pnpm demo:reset --target local`                                                          |
| Sidecar            | `infra/compose/docker-compose.dev.yml`: Keycloak on port 8080; OSRM only with `pnpm dev:routing`, after `pnpm osrm:build` |
| App                | `pnpm mobile:dev`                                                                                                         |

The phone, the auth server and Keycloak must see one issuer URL. The default is `idp.127.0.0.1.sslip.io`, used with `adb reverse`. For a phone on Wi-Fi, set `COUSJ_LAN_IP` to the PC's private address; `tools/dev/lan-env.ts` derives the variables and refuses a public address. The design's local tile server (01 §5.2.2) is not in the dev compose file.

A test WAF (Coraza with the OWASP rule set) runs only locally and on CI runners (the weekly `waf-lane` workflow), as its own Compose project (`infra/waf/`, `pnpm waf:test`, [ADR 0026](../adr/0026-test-waf.md)). It stands in front of the edge configuration with a stand-in for the API, or with the real local stack (`infra/waf/docker-compose.stack.yml`); no host runs it.

## Staging

| Item                     | Value                                                                                                                                                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compose profiles         | `core`, `pooler`, `studio`, `edge`, `idp-dev` (`infra/compose/staging.plain.env`)                                                                                                                                                                    |
| Public names             | `api.`, `console.`, `tiles.`, `www.` and `idp.` under the public domain (`infra/caddy/Caddyfile.tmpl`)                                                                                                                                               |
| Per-IP limits per minute | sign-in 30, Realtime 60, API 600                                                                                                                                                                                                                     |
| Session limit            | 720 hours, then a fresh sign-in                                                                                                                                                                                                                      |
| Images                   | Pinned by digest, listed in `infra/compose/images.lock`                                                                                                                                                                                              |
| Host settings file       | `/opt/cousj/.env`, written once by `infra/scripts/env-assemble.sh`, never in the repository                                                                                                                                                          |
| Deploy                   | `deploy-staging` after each change to main, while the repository variable `STAGING_DEPLOY` is `on`; `infra/scripts/deploy.sh` ([runbook](../runbooks/staging-host.md))                                                                               |
| Console staff personas   | On staging, `demo-reset.sh` gives the two staff personas a private password from the host setting `STAFF_PERSONA_PASSWORD` and refuses to run without a private one (`tools/checks/demo-reset-script.test.ts`, [runbook](../runbooks/demo-reset.md)) |

`deploy.sh` refuses a commit that is not on main, dumps the database, applies new migrations, sets the database settings and Vault entries, installs the functions, starts the stack, restarts PostgREST with the other services after the database, and runs `infra/scripts/smoke.sh`. PostgREST keeps idle database connections for up to 30 minutes (`infra/compose/docker-compose.cousj.yml`, `tools/checks/compose-guard.test.ts`, `host-scripts.test.ts`). A failure after the database is touched puts the previous release back. Migrations are forward-only, so a rollback does not undo them.

## Where configuration lives

| Class                              | Where                                                                                               | Secret | Changed by                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------- |
| Build-time public values           | `EXPO_PUBLIC_*` (app), `VITE_*` (console); on a host, `deploy.sh` writes the console's `/config.js` | Never  | A rebuild or deploy                                     |
| Server secrets and deploy settings | Host `.env`, GitHub environment secrets, database Vault                                             | Yes    | The person who operates the host                        |
| Business settings                  | `public.app_settings`, each row with a schema and a version                                         | No     | Admins through audited RPCs; some rows are not editable |
| Public runtime settings            | The `app_settings` rows marked public, read by `get_public_config()`                                | No     | As above                                                |
| Database settings                  | `app.env`, `app.auth_allowed_providers`, `app.auth_allowed_tids`, `app.auth_allowed_email_domains`  | No     | `deploy.sh` (locally `tools/keycloak/auth-gucs.ts`)     |

`app.staff_mfa_required` is read by the staff checks. `deploy.sh` does not set it, and an unset value means MFA is required. Design [01 §6.1](../design/01-architecture.md) lists it among the settings the deploy writes.

`get_public_config()` is the only function a signed-out caller may run. It carries, among others, `app.min_version`, `app.maintenance` and the map URLs.

## Build profiles and identifiers

`apps/mobile/eas.json` and `apps/mobile/app.config.ts`, driven by `APP_ENV`. Android minimum SDK 26; iOS deployment target 16.4.

| Profile       | Identifier          | URL scheme      | Notes                                                             |
| ------------- | ------------------- | --------------- | ----------------------------------------------------------------- |
| `development` | `app.cousj.dev`     | `cousj-dev`     | Development client; the only profile that allows cleartext        |
| `e2e`         | `app.cousj.dev`     | `cousj-dev`     | APK; iOS simulator build                                          |
| `staging`     | `app.cousj.staging` | `cousj-staging` | Internal APK                                                      |
| `production`  | `lb.edu.usj.cousj`  | `cousj`         | Reserved for USJ's store accounts; this project does not build it |

There is no over-the-air update and no Expo Go.

The workflow [`eas-android-build`](../../.github/workflows/eas-android-build.yml) starts one Android build in Expo (profile `development`, `e2e` or `staging`) from main, by hand, in the protected environment `eas-build`, where the Expo token is kept ([ADR 0029](../adr/0029-eas-cli-in-actions.md), `tools/ci/eas-build.test.ts`). It has run (run 52362491817, 28 Dec 2026, staging); the repository records no result of the build it started.

## Guards

| Check (`tools/checks`)                | Fails when                                                                |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `env-check`                           | A variable and its `.env.example` disagree, or a public name looks secret |
| `cleartext-guard`, `native-guard`     | A staging or production build allows cleartext or an unlisted permission  |
| `compose-guard`                       | A port is public beyond Caddy, or an image is not pinned                  |
| `profile-guard`                       | A production default turns on a test-only profile                         |
| `stack-parity`                        | The CLI's database image and `images.lock` differ                         |
| `gitleaks` (`security/gitleaks.toml`) | A secret pattern appears                                                  |

## Production

Not built yet. The design proposes the hostnames and the USJ identity registration ([01 §7 and §8](../design/01-architecture.md)); the steps for STI are in the [deployment guide](../dg/README.md) and the [installation guide](../ig/README.md).
