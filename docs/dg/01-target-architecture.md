# 01 · Target architecture and sizing

> Sources: design 01 §3.2 (PostgreSQL requirements), §5.4.4, §5.5 (production at USJ), §12 (Realtime), §15 (scaling notes); `infra/compose/docker-compose.cousj.yml`, `images.lock`, `infra/realtime/tenant.json`; chapters 02, 03, 04, 06a and 14. Written at: B52 (core draft), B108 (final, proven by the DG rehearsal); the ADD-DOC-ARCH row names B51 and B105 (BUILD-STEPS §10.2).

**Draft status.** The picture below is what the repository builds today (staging) plus what the design says STI chooses for production. A line marked UNVERIFIED has no run behind it; a line marked NOT BUILT describes something the design asks for that is not in the repository. The sizing figures for production are the design's estimates, not measurements: the load test that would measure them (B101) has not run.

## The picture in one page

CoUSJ is a closed carpool service. The members' phones talk to one public address per purpose, all behind one front door. Everything the service stores lives in one PostgreSQL database.

```
phones, console, web pages
          │  HTTPS (443)
          ▼
   Caddy  ── TLS, routing, headers, rate limits, redacted logs
          │
          ├─→ Envoy (api-gw) ─→ Auth (GoTrue) · REST (PostgREST) · Realtime · Storage · Edge Functions
          │                                   │
          │                                   ▼
          │                         PostgreSQL 17 (the only database)
          ├─→ static files: the console, the public pages, the map files
          └─→ Keycloak (staging only: the stand-in for USJ's Microsoft sign-in)
```

Three of the design's principles (design 01 §1) shape the deployment: TLS on every hop that leaves a host (inside one host, containers talk on a private Docker network); no coordinate or personal data in a URL; and the routing service is never exposed publicly.

## What runs on the host

The stack is Docker Compose. `infra/compose/docker-compose.cousj.yml` puts our services around the vendored upstream Supabase self-hosting files (`infra/supabase-docker`, pinned by commit). Each container image is pinned by digest in `infra/compose/images.lock`; chapter 11, drafted since, is where changing one will be covered. Services are grouped in **profiles**, and `COMPOSE_PROFILES` in the host's environment file chooses which run.

| Profile   | Services                                                                               | Role                                                                                                                                |
| --------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `core`    | `db`, `auth`, `rest`, `realtime`, `storage`, `imgproxy`, `meta`, `functions`, `api-gw` | The database and the services around it. Staging and production both run it.                                                        |
| `edge`    | `caddy`                                                                                | The front door: TLS (chapter 04), the sites, the static files.                                                                      |
| `pooler`  | `supavisor`                                                                            | A connection pool, for any client that connects to the database from outside the stack.                                             |
| `studio`  | `studio`                                                                               | Upstream's database dashboard. Optional; the stack does not wait for it.                                                            |
| `idp-dev` | `keycloak`                                                                             | A stand-in identity provider. **Staging only**: the production host refuses it (`preflight.sh`, chapter 02; sign-in is chapter 05). |

Staging runs `core,pooler,studio,edge,idp-dev` (`infra/compose/staging.plain.env`), plus `routing` while a routing graph is installed. A production host runs `core` and `edge`, with the `pooler` and `studio` as STI chooses (UNVERIFIED: no production profile list has been run).

The routing service (`osrm`, profile `routing`) has run on staging since 26 December 2026 ([TD 09](../td/09-matching-maps-routing.md)). Its road graph is built off the host (`pnpm osrm:build`); the `route-data` workflow builds and checks it and sends it to staging only while the repository variable `ROUTE_DATA_SEND` is `on`, and the deploy turns the profile on while a graph is there. On a host without a graph, `OSRM_URL` stays empty (as in `staging.plain.env` before an install) and every price quote is the straight-line estimate of design 04 §3.7. Not in the deployed stack, although the design lists them: a test WAF (B50a; one runs locally only, `infra/waf/`, [waf-integration.md](waf-integration.md)), a fictitious wallet partner (`mockwallet`, extra 6), an error-tracking server (none by decision of 15 Dec 2026) and an optional uptime monitor. The map files come from the `map-data` workflow, which builds them monthly and sends them to staging while `STAGING_DEPLOY` is `on` (the design plans a quarterly refresh): `deploy.sh` receives them over the deploy key, and Caddy serves them (chapter 07).

Beside the containers, the host has: the release folders (`/opt/cousj/releases/<commit>`, five kept), the host scripts (`/opt/cousj/bin`, chapter 06b), the root-only environment file `/opt/cousj/.env` (chapter 03), the data folder (`/opt/cousj/data`: the database, the storage files, the console) and the backups (chapter 09). Chapter 02 builds that layout.

## The database

PostgreSQL 17 is the **only** database management system, in every environment. Everything is in it: the tables, authentication, file metadata, Realtime authorisation, the scheduled jobs (`pg_cron`), the notification queue, the rate-limit counters and the wallet ledger. The design names no Redis, MySQL, MongoDB or message queue (design 01 §3.2). Keycloak keeps its own data in a second database of the same server, on staging only.

| Item           | Requirement                                                                                                                                                                                                                                                                | Where it is set                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server         | PostgreSQL 17: the image `supabase/postgres:17.12.0.002`, pinned by digest (`images.lock`). A test keeps the local CLI stack on the same image.                                                                                                                            | `images.lock`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Extensions     | `postgis` (schema `extensions`), `btree_gist`, `pg_trgm`, `unaccent`, `pg_stat_statements`, `pg_cron`, `pg_net`, `supabase_vault`. The image ships them. `pgtap` is for tests only and is never installed in production.                                                   | the migrations and the image                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Roles, schemas | Upstream's roles (`authenticator`, `anon`, `authenticated`, `service_role`, `supabase_auth_admin`, `supabase_storage_admin`, …) and schemas, plus ours: `private` and `svc`.                                                                                               | the image's init scripts, then the migrations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Settings       | The GUCs `app.env`, `app.auth_allowed_providers`, `app.auth_allowed_tids` and `app.auth_allowed_email_domains`, set at every deployment. `app.staff_mfa_required` defaults to on and fails closed.                                                                         | `deploy.sh` (chapter 05)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Log settings   | The design asks for `log_parameter_max_length = 0` and `log_parameter_max_length_on_error = 0` (slow-query lines never print bind values), `log_min_duration_statement = 1000` (queries over a second are logged) and `log_statement = 'ddl'` (schema changes are logged). | The parameter limits (and `auto_explain.log_min_duration = -1`, with its parameter limit at 0: the image preloads `auto_explain`, whose logged plans show bound values) and `log_min_duration_statement` are `-c` flags of the `db` command in `infra/compose/docker-compose.cousj.yml`; `log_statement = 'ddl'` is the image's own value. The command keeps upstream's `log_min_messages = fatal`: the image's init scripts run as `postgres` with the database password, and at any lower level they would be written to the log (shown in a container, B16a). `deploy.sh` raises `log_min_messages` to `log` for the `postgres` database after the init, so slow queries and DDL of sessions are logged; the server's own lines (checkpoints) and ERROR lines are not. The image's three internal roles keep `log_statement = none`. `compose-guard` fails on a setting missing or different; `smoke.sh` reads them from the running server as `postgres`. UNVERIFIED on a real host until the first deploy runs the smoke test. |

**An external or STI-managed PostgreSQL** is possible only if it offers every extension above and lets the deployment create the Supabase roles and schemas. It is untested and is not the default: the working assumption is the `db` container of this stack (design 01 §3.2; the answer of STI to e-mail 2, question 5, is pending).

## Sizing

### Staging, as built

One virtual machine, one host (the Google Cloud free-trial VM of ADR 0017: 2 vCPU, 8 GB, 50 GB disk). It runs the `core` and `edge` profiles with `pooler`, `studio` and `idp-dev`, plus `routing` while a routing graph is installed. `deploy.sh` refuses to start a release with less than 2.5 GB of memory available (the console is built on the host). The full-stack RAM figure of the design (about 5.3 GB with everything listed) has not been measured on this host (UNVERIFIED until B16c's first run).

### Production at USJ

What CoUSJ delivers: the compose files, the `.env.example` files, the scripts, this guide and the runbooks. What STI decides: the hypervisor, the operating system, the network zone, the certificates, the monitoring and the backup target (design 01 §5.5, open question OQ-4).

| Item          | Pilot (the first semester, one or more campuses)                                                                                           | Campus-wide (about 15,000 accounts)                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Topology      | One VM runs every profile except `idp-dev` and `mockwallet`.                                                                               | An application VM (everything except the database) and a database VM, linked by TLS or WireGuard.   |
| Size (design) | About 8 vCPU, 32 GB, 250 GB SSD.                                                                                                           | Application VM about 8 vCPU and 16 GB; database VM about 8 vCPU, 32 GB, 250 GB with dedicated IOPS. |
| Availability  | 99.5 % a month (the design's default target). Planned maintenance outside 06:30–09:30 and 15:00–19:00, Beirut time, the two commute peaks. | the same                                                                                            |
| Identity      | USJ's Microsoft sign-in only (chapter 05).                                                                                                 | the same                                                                                            |
| Edge          | Behind USJ's WAF by default, with STI's certificates and `TRUSTED_PROXY_CIDRS` (chapters 04 and 14).                                       | the same                                                                                            |

Every size is an estimate [I] in the design; none has been measured. The load test (B101) is planned for after the freeze.

**Outbound network for STI's firewall** (design 01 §5.5): the Microsoft sign-in host (`login.microsoftonline.com`), `exp.host` (push notifications), the backup target, and `download.geofabrik.de` (the monthly map-data build, which may run off the host). The hosts of any extra STI turns on (a traffic provider, the fuel-price source, the wallet partner) are added when it does.

**Realtime limits.** Upstream's defaults would cap the service at about 200 concurrent users, so `deploy.sh` sets the tenant limits from `infra/realtime/tenant.json`, per environment:

| Environment              | Concurrent users | Events per second | Joins per second | Bytes per second | Connections (listener) |
| ------------------------ | ---------------- | ----------------- | ---------------- | ---------------- | ---------------------- |
| `staging`                | 500              | 200               | 100              | 200,000          | 1,000                  |
| `production-pilot`       | 2,000            | 500               | 200              | 500,000          | 5,000                  |
| `production-campus-wide` | 5,000            | 1,000             | 500              | 1,000,000        | 10,000                 |

(`max_channels_per_client` is 100 everywhere, and every tenant is private-only.) The listener figure is the Realtime container's `MAX_CONNECTIONS`, which the compose file fixes at 1,000 (staging's value) for every environment: `deploy.sh` does not set it, so raising it for production is a change to the compose file (a pull request), not a setting. `deploy.sh` applies the `staging` row when `APP_ENV` is not `production` and the `production-pilot` row when it is. **No script selects the campus-wide row**: moving to it is a manual step that no runbook covers yet (RB-SCALE-OUT, chapter 15). The one override is the environment-file value `REALTIME_TENANT_MAX_CONCURRENT_USERS`, which replaces the concurrent-users figure only.

## The load the design expects

From design 01 §15.1, for 15,000 accounts [I, to be tested by B101]:

| Quantity                 | Assumption                                                       | Value                                        |
| ------------------------ | ---------------------------------------------------------------- | -------------------------------------------- |
| Daily active members     | 20 % of 15,000                                                   | about 3,000                                  |
| Morning peak             | 60 % of the to-campus activity between 06:45 and 08:15           | about 1,800 members in 90 min                |
| API requests at the peak | 30 requests a session                                            | about 10 a second, bursts of 100             |
| Realtime connections     | members on chat or trip screens, plus live sessions of 400 trips | about 2,000                                  |
| Live-location messages   | 400 drivers, one position every 10 s, fan-out 3                  | about 160 a second                           |
| Push notifications       | reminders and events                                             | about 8,000 a day, 600 in the busiest minute |
| Database growth          | trips, bookings, messages (30-day purge), ledger                 | under 5 GB a year                            |

The load-test targets: search p95 under 300 ms, publish p95 under 500 ms, a Realtime join under 1 s and no HTTP 5xx at 100 requests a second plus 2,000 Realtime connections, on the pilot VM size.

## Where the limits are

- **PostgreSQL:** the volume is small. The risk is a slow search, so the search functions must stay index-driven; watch `pg_stat_statements` (a slow-query log is set at 1 s, in the compose file: see the table above).
- **Connections:** REST, Auth, Storage and Realtime share the database's connection limit (100 in the image, an estimate). Keep REST's pool small; route any outside client through the pooler.
- **Realtime** is the component to watch: each private channel join costs a query. The limits in the table above must be raised in production, as shown.
- **Stateless services** (REST, Auth, Storage, Functions) scale by adding copies behind Envoy; this is documented, not built.
- **The map files** are cached on the phones after the first download (about 5 MB a member); the first-day traffic is the thing to watch.

## The scale-out path (documented, not built)

1. Pilot: one VM.
2. Move the database to its own VM, with TLS in `verify-full` mode or a WireGuard link between the two.
3. Run two or more copies of the stateless services behind STI's load balancer; cluster Realtime.
4. Add a read replica of the database for search if it is needed.
5. Put a cache or CDN in front of the map files if USJ's bandwidth is a concern.

[RB-SCALE-OUT](../runbooks/scale-out.md) describes the path; none of these steps has been run, and the repository holds no second-VM compose file.

## Verification

- `docker compose ps` of the current release lists exactly the services of the profiles in `COMPOSE_PROFILES` (plus `osrm` while a routing graph is installed), all healthy.
- `sudo infra/scripts/smoke.sh` ends with `smoke: OK`.
- `psql` shows the extensions of the table above in `pg_extension`, and `show app.env` returns the environment's name.
- The Realtime tenant row matches `infra/realtime/tenant.json` for the environment (chapter 06a).
