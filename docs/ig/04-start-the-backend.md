# 04 · Start the backend

> Sources: design 01 §5.2.2 (what runs locally) and §5.2.5 (`pnpm dev:up`, `pnpm dev:doctor`); the root `package.json` scripts `dev:up`, `dev:up:checked`, `dev:down`, `db:reset`, `db:test`, `idp:test`; `infra/compose/docker-compose.dev.yml`; `supabase/config.toml`; `tools/keycloak/auth-gucs.ts`; `tools/realtime/tenant.ts`; `tools/doctor.ts`, on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete).

**Draft status.** Written from the scripts and the compose file. It was then followed from a fresh clone on a Linux cloud machine on Wed 23 Dec 2026 ([the dry-run log](dry-run-2026-12-23.md)). Where a statement depends on a run, it says UNVERIFIED.

## 4.1 Before you start

- Docker Engine is running (chapter 01).
- About 4 GB of memory is free (`pnpm mem`, chapter 01). On Windows, WSL2's memory cap has to leave room for it.
- You are in the repository root, and `pnpm install` has run (chapter 02).
- The name `idp.127.0.0.1.sslip.io` has to resolve on your machine: the local stack uses `sslip.io` host names, which a public DNS service answers with the address written in the name. That needs an internet connection and a router that does not block the answer. **Check it now**, because neither `pnpm dev:up` nor the doctor does: on Linux `getent hosts idp.127.0.0.1.sslip.io`, on Windows `nslookup idp.127.0.0.1.sslip.io`. It must answer `127.0.0.1`. If it does not, do chapter 09, section 9.3, before you go on; otherwise the stack starts and every sign-in fails (`getaddrinfo ENOTFOUND`).

## 4.2 Start it

```text
pnpm dev:up
```

(or `pnpm dev:up:checked` to read the free memory first). The script runs five things in order and stops at the first failure (the first two through `tools/dev/lan-env.ts`, which gives them the sign-in host names; the default is `127.0.0.1.sslip.io`, and chapter 06, section 6.8 sets another for a phone on the Wi-Fi):

1. `supabase start -x vector,logflare`: the Supabase CLI's stack in Docker, project id `cousj`: the database (PostgreSQL), the sign-in service (GoTrue), the REST gateway, Realtime, Storage, Edge Functions, Studio and an e-mail catcher. The `-x` flag leaves out the log collector (`vector`) and the analytics server (`logflare`). Design 01 §5.2.2 also expects the image resizer (imgproxy) for avatars, but `supabase/config.toml` has its `[storage.image_transformation]` section commented out, so whether the CLI starts it is UNVERIFIED. The first start pulls the images (about 8 GB of disk), so it needs the internet; in the run of 23 Dec the whole `pnpm dev:up` took 90 seconds on a fast cloud link, and it will take far longer on a home line. The Supabase CLI also sends usage statistics to its maker by default; `pnpm exec supabase telemetry disable` turns that off before the first start.
2. `docker compose -f infra/compose/docker-compose.dev.yml up -d --wait`: the **sidecar**, joined to the stack's Docker network `supabase_network_cousj`. It starts Keycloak (the fictitious identity provider, realm `usj-dev`) and waits until its health check passes. The realm is re-imported at each start because Keycloak keeps its data in memory.
3. `node tools/dev/lan-env.ts --check` (it also runs right after step 1): reads the running GoTrue's issuer and callback, and Keycloak's host once it is up, and stops if they are not the ones this start was meant to set (a bare `supabase start` leaves the literal text `env(KEYCLOAK_ISSUER_URL)`).
4. `node tools/keycloak/auth-gucs.ts`: sets the three sign-in allow-lists as database settings (chapter 03, section 3.7) and restarts GoTrue so it reads them. It does nothing when they are already set.
5. `node tools/realtime/tenant.ts`: sets the Realtime tenant to private channels only, with the repository's limits (`infra/realtime/tenant.json`), and waits until Realtime refuses a public join.

The migrations run when the stack first starts, and the database is empty of demo data until chapter 05.

## 4.3 What is running

| Service                                           | Address on the machine                              | Note                                                                  |
| ------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------- |
| API gateway (all REST, Auth, Realtime, Functions) | `http://127.0.0.1:54321`                            | `[api] port` in `supabase/config.toml`                                |
| PostgreSQL                                        | `127.0.0.1:54322`                                   | `[db] port`                                                           |
| Studio                                            | `http://127.0.0.1:54323`                            | local only; never expose it on the LAN (design 01 §5.2.2)             |
| E-mail catcher                                    | `http://127.0.0.1:54324`                            | `[local_smtp] port`; the app sends no real e-mail                     |
| Keycloak                                          | `http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev` | the issuer; the same URL inside and outside Docker (design 01 §5.2.3) |

**Routing (optional).** `pnpm osrm:build` downloads Geofabrik's Lebanon extract and builds the car graph into `.osrm/` (needs Docker); `pnpm dev:routing` then starts `osrm` on the stack's network, and `OSRM_URL=http://osrm:5000` in `supabase/functions/.env` makes the functions use it. Without it, routing falls back to the straight-line estimate (design 04 §3.7). **Not running yet, although design 01 §5.2.2 lists them:** no tile server on port 8088 and no MockWallet on port 8089 in `pnpm dev:up` (`pnpm tiles:build` builds map files). Metro (port 8081) belongs to chapter 06.

## 4.4 Check it

Run these now, **before** you load the demo data (chapter 05): both test commands below need a database without it. To run them later, do `pnpm db:reset` and `pnpm dev:up` first, and load the demo data again afterwards.

```text
pnpm dev:doctor
```

The doctor now adds one line when the database answers, **local sign-in allow-lists**: `ok` when the three settings are set. Expect the other lines as chapter 01 describes them. Then two quick checks of the stack itself:

- **`pnpm db:test`** runs the database tests (pgTAP) against the running stack.
- **`pnpm idp:test`** signs every fictitious persona in through Keycloak and GoTrue and checks the claims, the real end-to-end proof that the single-issuer setup works. It sets the allow-lists first (`tools/keycloak/auth-gucs.ts`). Run it when sign-in misbehaves rather than every time.

In the run of 23 Dec, on a freshly reset database, `db:test` passed 15,302 tests in under a minute and `idp:test` passed 81 in 12 seconds. CI runs both in its `db` job.

## 4.5 Reset, stop, start again

| Command         | Does                                                                                                                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm db:reset` | `supabase db reset`: rebuilds the local database from the migrations and loads `supabase/seed.sql` and `supabase/seed/local-placeholders.sql`. **It drops the sign-in allow-lists and resets the Realtime tenant**: run `pnpm dev:up` again afterwards. |
| `pnpm dev:down` | stops the sidecar, then the Supabase stack. Use it before you start anything else heavy, and before running the production compose on the PC (design 01 §5.4, option c: the two do not fit in 8 GB together and share ports)                            |
| `pnpm dev:up`   | again: a stack that is already up is left as it is, and the two scripts only re-set what is missing                                                                                                                                                     |

A stack that is stopped and started again keeps the schema it had. After you pull new migrations, run `pnpm db:reset` (then `pnpm dev:up`) before you trust the data.

## 4.6 When it does not start

The common causes are the machine's memory, a port already in use (54321 to 54324 or 8080) and the host name not resolving. Chapter 09 collects them with the fixes. First: `pnpm mem` for memory, `pnpm dev:doctor` for the toolchain, `docker ps` to see what runs, and `pnpm dev:down` before a second try.
