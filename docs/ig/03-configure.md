# 03 · Configure

> Sources: design 01 §6.1 to §6.5 (the `.env.example` files and the name checks); the committed `.env.example` files; `supabase/config.toml`; `infra/compose/docker-compose.dev.yml`; `infra/keycloak/README.md`; `apps/mobile/src/lib/env.ts`; `apps/console/src/config.ts`; `tools/e2e-console.ts`; the generated configuration reference (CR, `docs/generated/config-reference.md`, 09 §9.2 to §9.3), on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete).

**Draft status.** Written from the files named above; no `.env` was created or read for it. A line marked UNVERIFIED has no run behind it.

## 3.1 The short answer

**To start the local backend you configure nothing.** The local Supabase stack takes its settings from the tracked `supabase/config.toml`, and Keycloak and its realm from `infra/compose/docker-compose.dev.yml` and `infra/keycloak/`. Their local values are not secrets (design 01 §6.3) and are committed on purpose, because the Supabase CLI hands a literal `env(...)` to GoTrue as text when the variable is unset. Go straight to chapter 04.

You create an environment file only when you run a **built app or console against the local stack**, which needs two public values: the stack's API URL and its publishable key.

## 3.2 The rules every `.env` follows

- **Only `.env.example` files are committed.** Every real `.env` is in `.gitignore`. A `.env.example` lists names and comments, never a value (design 01 §6.5).
- **Never put a secret in the app or the console's file.** `EXPO_PUBLIC_*` (app) and `VITE_*` (console) values are written into the built app or bundle in plain text. `pnpm env:check` refuses a public name that looks secret and any name missing from its `.env.example`, or the other way round.
- **A wrong value stops the app or console at start-up** with an error that names the variable and never prints its value (`apps/mobile/src/lib/env.ts`, `apps/console/src/config.ts`).

## 3.3 Which file for what

| File                              | Read by                                 | Local use                                                                                                                                        |
| --------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/mobile/.env.example`        | the app's `app.config.ts` and its build | yes: the two public values of section 3.4                                                                                                        |
| `apps/console/.env.example`       | Vite, for the console                   | yes: the same two values, section 3.5                                                                                                            |
| `supabase/functions/.env.example` | `supabase functions serve --env-file`   | only to run Edge Functions that call outside services, section 3.6                                                                               |
| `infra/compose/.env.example`      | a host's compose project (`deploy.sh`)  | **no**: staging and production hosts only (DG chapter 03)                                                                                        |
| `infra/watchdog/.env.example`     | the optional Uptime Kuma host           | **no**: not a local file (the default watchdog is the uptime-probe workflow, which keeps its token in GitHub secrets: runbook `uptime-probe.md`) |

The CR lists every name in these files with the comment written above it. It is generated, never edited by hand: `pnpm docs:gen`. Values are not listed in it, by design.

## 3.4 The app (`apps/mobile/.env`)

Copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill in (the design says `app.config.ts` reads it locally, 01 §6.2; UNVERIFIED on a run):

| Name                                   | Local value                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`             | the API address of the running stack. Plain HTTP is accepted only in the `development` build profile; every other profile needs HTTPS |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the stack's publishable key. It must look like `sb_publishable_…`; a secret key or a legacy JWT is refused                            |
| `EXPO_PUBLIC_IDP_END_SESSION_URL`      | optional. Keycloak's end-session URL, so that Sign out also opens its logout page; leave it empty in the production build             |
| `EXPO_PUBLIC_AUTHORS`                  | optional. The name or names on About's authors line; empty means no line. Never commit a real name                                    |

Where the values come from: start the stack (chapter 04), then run `pnpm exec supabase status -o env`. The repository's own console test harness reads the same output and keeps two names from it, `API_URL` and `PUBLISHABLE_KEY` (`tools/e2e-console.ts`). For the key, take `PUBLISHABLE_KEY`, not `ANON_KEY`: the output lists both, and `ANON_KEY` is a legacy JWT that is refused. The API URL on the machine that runs Docker is `http://127.0.0.1:54321` (the port is `[api] port` in `supabase/config.toml`). A phone or an emulator reaches the PC under another name: that is the single-issuer rule (design 01 §5.2.3), set up in chapter 06. On CLI 3.4.0 it prints lines of the form `NAME="value"`; take the value without the quotes. The same output also holds the local secret keys: copy only those two, and paste none of it into an issue or a chat.

## 3.5 The console (`apps/console/.env`)

| Name                            | Local value                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `VITE_API_URL`                  | the same API address; plain HTTP is accepted only when `VITE_APP_ENV` is `local`                                   |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the same publishable key                                                                                           |
| `VITE_APP_ENV`                  | `local`, `staging` or `production`                                                                                 |
| `VITE_IDP_END_SESSION_URLS`     | optional JSON with a `keycloak` and/or an `azure` end-session URL (both must be HTTPS), for the console's sign-out |

On a host, `deploy.sh` writes the host's public values to `/config.js`, and those win over the build's values, so one build serves any host (DG chapter 07). That does not apply to the local run.

## 3.6 Edge Functions (`supabase/functions/.env`)

The CLI itself supplies `SUPABASE_URL` and the service keys. The file lists only the extra names: the Expo push service's `EXPO_ACCESS_TOKEN` and `EXPO_PUSH_URL`, `OPS_HEALTH_TOKEN`, `INTERNAL_FUNCTIONS_SECRET`, `OSRM_URL`, the build labels `APP_ENV` and `COUSJ_RELEASE`, and `COUSJ_STATUS_DIR`. **Several of these are real secrets**: leave them unset for a local look at the app, and never commit the file or paste its values into a chat, an issue or a pull request. What an unset name does is written in the file and in `supabase/config.toml`: with `OSRM_URL` unset every price quote is the straight-line estimate (design 04 §3.7); `EXPO_PUSH_URL` has no default, so nothing reaches a real push host until it is set, and `config.toml` says that when a push function's setting is unset "the functions then refuse every call"; `APP_ENV` and `COUSJ_RELEASE` may stay empty locally; with `COUSJ_STATUS_DIR` unset the backup and disk checks of `ops-health` are null.

## 3.7 Local sign-in settings (nothing to edit)

Three database settings tell the sign-in hooks which provider, tenant and e-mail domains to admit: `app.auth_allowed_providers`, `app.auth_allowed_tids` and `app.auth_allowed_email_domains`. `pnpm db:reset` drops them, and `pnpm dev:up` sets them again from the fictitious personas (`node tools/keycloak/auth-gucs.ts`). After a `pnpm db:reset` **run `pnpm dev:up` again**, or every local sign-in is refused; the doctor reports it. They are never edited by hand locally.
