# 04 · Start the backend

> Sources: design 01 §5.2.2 (what runs locally) and §5.2.5 (`pnpm dev:up`, `pnpm dev:doctor`); the root `package.json` scripts `dev:up`, `dev:up:checked`, `dev:down`, `db:reset`, `db:test`, `idp:test`; `infra/compose/docker-compose.dev.yml`; `supabase/config.toml`; `tools/keycloak/auth-gucs.ts`; `tools/realtime/tenant.ts`; `tools/doctor.ts`, on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete).

**Draft status.** Written from the scripts and the compose file, then run on a Linux cloud machine on Wed 23 Dec 2026 ([the Linux transcript](transcript-linux-cloud-2026-12-23.md)). Its timings are that machine's, through a registry mirror, and say nothing about a PC. Where a statement still depends on a run, it says UNVERIFIED.

## 4.1 Before you start

- Docker Engine is running (chapter 01).
- About 4 GB of memory is free (`pnpm mem`, chapter 01). On Windows, WSL2's memory cap has to leave room for it.
- You are in the repository root, and `pnpm install` has run (chapter 02).
- The names `idp.127.0.0.1.sslip.io` and `api.127.0.0.1.sslip.io` have to resolve on your machine: the local stack uses `sslip.io` host names, which a public DNS service answers with the address written in the name. That needs an internet connection and a router that does not block the answer. **Check it before you start**: `nslookup idp.127.0.0.1.sslip.io` (and the same for the `api.` name; on a Linux system without `nslookup`, `getent hosts <name>`) must answer `127.0.0.1` for both. If one does not, use chapter 09, section 9.3. `pnpm dev:up` does not check this: it succeeds anyway, and `pnpm idp:test` then fails with `getaddrinfo ENOTFOUND`.

## 4.2 Start it

```text
pnpm dev:up
```

(or `pnpm dev:up:checked` to read the free memory first). The script runs five things in order and stops at the first failure (the first two through `tools/dev/lan-env.ts`, which gives them the sign-in host names; the default is `127.0.0.1.sslip.io`, and chapter 06, section 6.8 sets another for a phone on the Wi-Fi):

1. `supabase start -x vector,logflare`: the Supabase CLI's stack in Docker, project id `cousj`: the database (PostgreSQL), the sign-in service (GoTrue), the REST gateway, Realtime, Storage, Edge Functions, Studio and an e-mail catcher. The `-x` flag leaves out the log collector (`vector`) and the analytics server (`logflare`). Design 01 §5.2.2 also expects the image resizer (imgproxy) for avatars, but `supabase/config.toml` has its `[storage.image_transformation]` section commented out, and no imgproxy container started in the run of Wed 23 Dec 2026. The first start pulls the images, so it needs the internet and takes longer; in the run of Wed 23 Dec 2026 the images of the stack and Keycloak took about 7.6 GB of disk and the first start 1 min 20 s, on a fast cloud link.
2. `docker compose -f infra/compose/docker-compose.dev.yml up -d --wait`: the **sidecar**, joined to the stack's Docker network `supabase_network_cousj`. It starts Keycloak (the fictitious identity provider, realm `usj-dev`) and waits until its health check passes. The realm is re-imported at each start because Keycloak keeps its data in memory.
3. `node tools/dev/lan-env.ts --check` (it also runs right after step 1): reads the running GoTrue's issuer and callback, and Keycloak's host once it is up, and stops if they are not the ones this start was meant to set (a bare `supabase start` leaves the literal text `env(KEYCLOAK_ISSUER_URL)`).
4. `node tools/keycloak/auth-gucs.ts`: sets the three sign-in allow-lists as database settings (chapter 03, section 3.7) and restarts GoTrue so it reads them. It does nothing when they are already set.
5. `node tools/realtime/tenant.ts`: sets the Realtime tenant to private channels only, with the repository's limits (`infra/realtime/tenant.json`), and waits until Realtime refuses a public join.

The migrations run when the stack first starts, and the database is empty of demo data until chapter 05. The output of this command can include the stack's local keys (it did, as one JSON line, in the run of Wed 23 Dec 2026): take that line out before you share the output.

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

```text
pnpm dev:doctor
```

The doctor now adds one line when the database answers, **local sign-in allow-lists**: `ok` when the three settings are set. Expect the other lines as chapter 01 describes them. Then two quick checks of the stack itself:

- **`pnpm db:test`** runs the database tests (pgTAP) against the running stack.
- **`pnpm idp:test`** signs every fictitious persona in through Keycloak and GoTrue and checks the claims, the real end-to-end proof that the single-issuer setup works. It sets the allow-lists first (`tools/keycloak/auth-gucs.ts`). Run it when sign-in misbehaves rather than every time.

Run `pnpm db:test` **first, on a database that holds no data**: right after the first `pnpm dev:up`, or after `pnpm db:reset` and `pnpm dev:up`. After `pnpm idp:test`, `pnpm int:test` or `pnpm demo:reset` it fails although nothing is wrong with your install (chapter 08, section 8.3). Both passed in that order in the run of Wed 23 Dec 2026; CI runs `pnpm idp:test` after pgTAP in its `db` job, and `pnpm int:test` on a stack of its own in its `integration` job.

If `pnpm db:test` says that a function does not exist, the database volume is older than the migrations (a stack that is stopped keeps its data). Run `pnpm db:reset`, then `pnpm dev:up`, then `pnpm db:test` again.

## 4.5 Reset, stop, start again

| Command         | Does                                                                                                                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm db:reset` | `supabase db reset`: rebuilds the local database from the migrations and loads `supabase/seed.sql` and `supabase/seed/local-placeholders.sql`. **It drops the sign-in allow-lists and resets the Realtime tenant**: run `pnpm dev:up` again afterwards. |
| `pnpm dev:down` | stops the sidecar, then the Supabase stack. Use it before you start anything else heavy, and before running the production compose on the PC (design 01 §5.4, option c: the two do not fit in 8 GB together and share ports)                            |
| `pnpm dev:up`   | again: a stack that is already up is left as it is, and the two scripts only re-set what is missing                                                                                                                                                     |

A stack that is stopped and started again keeps the schema it had. After you pull new migrations, run `pnpm db:reset` (then `pnpm dev:up`) before you trust the data.

## 4.6 When it does not start

The common causes are the machine's memory, a port already in use (54321 to 54324 or 8080) and the host name not resolving. Chapter 09 collects them with the fixes. First: `pnpm mem` for memory, `pnpm dev:doctor` for the toolchain, `docker ps` to see what runs, and `pnpm dev:down` before a second try.
