# 14 · Scalability, operations, observability and backups

> Sources: design 01 §13–§15. Written at: B101 (the load-test report and the EXPLAIN plans, 09 §4.13), B105 (complete); the ADD-DOC-ARCH row also names B51 (BUILD-STEPS §10.2). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The figures for load and sizing are **design estimates, not measurements**. The load test (step B101) is only partly run (`evidence/load/`).

## Load model and targets (design 01 §15)

| Quantity                     | Design assumption                                    |
| ---------------------------- | ---------------------------------------------------- |
| Accounts                     | 15,000                                               |
| Daily active members         | 3,000                                                |
| Peak API load                | about 10 requests a second on average, bursts of 100 |
| Realtime connections at peak | about 2,000                                          |
| Database growth              | under 5 GB a year                                    |

Acceptance targets for the load test: search p95 under 300 ms, publish p95 under 500 ms, Realtime join under 1 s, no HTTP 5xx.

## What scales how

| Part                                                            | Today                                                                                                                                                                                                      | Next step (documented, not built)                       |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| PostgreSQL                                                      | one container beside the other services                                                                                                                                                                    | a second VM for the database; a read replica for search |
| Stateless services (PostgREST, GoTrue, Storage, Edge Functions) | one of each                                                                                                                                                                                                | replicas behind the gateway                             |
| Realtime                                                        | one instance; limits per environment in [`infra/realtime/tenant.json`](../../infra/realtime/tenant.json) (500 concurrent users on staging, 2,000 planned for a production pilot)                           | raise the limits; cluster                               |
| Static files and map tiles                                      | served by Caddy from disk                                                                                                                                                                                  | a cache or CDN in front                                 |
| Routing (OSRM)                                                  | in both compose files behind the `routing` profile; optional locally; on a host only once a graph is installed (`deploy.sh mapdata graph`), installed on staging on 26 December 2026; not in CI (step B15) | one instance per application VM                         |

Search uses a route corridor in PostGIS with spatial indexes ([chapter 09](09-matching-maps-routing.md)). The search plan and timing are recorded from a local stack ([record](../perf/matching.md)). Production sizing is in the [deployment guide, chapter 01](../dg/01-target-architecture.md).

## Deployment and operations

- One host runs the compose stack: the vendored Supabase compose with `infra/compose/docker-compose.cousj.yml` over it, images pinned by digest in `infra/compose/images.lock`.
- Staging is deployed automatically after each change on main (`deploy-staging`, on when the repository variable `STAGING_DEPLOY` is `on`), with a preflight, a smoke test and a rollback (`infra/scripts/deploy.sh`, `smoke.sh`). The repository records that staging was deployed (row counts read there on 22 Dec, step B23).
- Scheduled database jobs (`pg_cron`):

| Job                                                                                         | Schedule (cron, database time) |
| ------------------------------------------------------------------------------------------- | ------------------------------ |
| `trip-tick`, `outbox-sweep`, `release-due`                                                  | every minute                   |
| `auto-close`, `moderation-expiry`, `ratings-prompt`, `saved-search-match`                   | every 5 minutes                |
| `push-receipts`                                                                             | every 15 minutes               |
| `route-retry`, `complete-deletions`                                                         | every 10 minutes               |
| `media-sweep`                                                                               | every 5 minutes                |
| `materialise-series`, `export-sweep`, `fuel-price-fetch`                                    | hourly                         |
| `privacy-retention`, `core-invariants`, `dst-reanchor`, `impact-steps`, `wallet-invariants` | daily                          |

## Observability

No error-tracking server is run and no error-reporting SDK ships (decision of 15 Dec 2026). A crash on a phone is known only when somebody reports it.

| Signal                                         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ops-health` (`supabase/functions/ops-health`) | token-protected; database, routing, push outbox, failed or stale jobs, backup age, disk use. It never returns member data (`health.test.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `uptime-probe`                                 | a GitHub Actions workflow, every two hours, checks the public hosts and certificates; a failed run is the alert ([runbook](../runbooks/uptime-probe.md)). It is scheduled, but GitHub starts it late or skips runs: those of 31 Dec 2026 and 1 Jan 2027 were about 5 to 10 hours apart ([run 53149968031](https://github.com/christoyaz/cousj/actions/runs/53149968031) passed on Fri 1 Jan 2027, and a scheduled run [failed](https://github.com/christoyaz/cousj/actions/runs/52205013454) on Mon 28 Dec 2026); no record shows that the alert e-mail reached anyone |
| Logs                                           | Docker logs rotate at 10 MB × 5 files per service; Caddy's access log masks addresses, drops query strings and credentials, and is kept 14 days at most (`infra/caddy/Caddyfile.tmpl`, `caddyfile.test.ts`)                                                                                                                                                                                                                                                                                                                                                            |
| Audit log                                      | a chained, append-only table; `private.verify_audit_chain()` checks it (`02-audit-log.test.sql`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

The logging rules (what a log line may contain) are in design 01 §14.1 and §14.2. Full detail: [deployment guide, chapter 10](../dg/10-monitoring-and-alerting.md).

## Backups

| Item                    | As built                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| What                    | nightly `pg_dump` and roles file, plus storage files except the data export files (`infra/scripts/backup.sh`)                |
| Encryption and place    | restic, client-side encrypted, to Azure Blob storage set up by the project owner ([ADR 0021](../adr/0021-restic-backups.md)) |
| Schedule                | systemd timer at 00:30 UTC; a restore drill on the 1st of each month (`infra/systemd/`)                                      |
| Retention               | 7 daily and 4 weekly snapshots                                                                                               |
| Restore                 | into a scratch database by default; `--live` needs a typed phrase (`restore.sh`)                                             |
| Recovery point, staging | 24 hours                                                                                                                     |

- The first scheduled staging backup that passed ran on 24 Dec 2026 at 00:30 UTC, as reported by the project owner on 24 Dec 2026 (decisions log); no output of that run is kept in the repository.
- A restore drill on the local stack (`pnpm drill:restore`: back up, restore into a scratch database, replace the local database, check it) passed on 24 Dec 2026 ([record](../../evidence/steps/b17/restore-drill-local.md)). It does not prove the staging host, the Azure repository, the timers or a restore of the storage files.
- **No record shows a restore drill on the staging host**, and no restore time there is known. The scripts are tested by `tools/checks/backup-scripts.test.ts`.
- After a live restore, the [runbook](../runbooks/backups.md) has the retention job run by hand and unsent pushes cancelled before the deploy.
- **Not built:** replaying account deletions after a restore; continuous WAL archiving for production (the design's recovery point of 5 minutes).
- Procedure: [backups runbook](../runbooks/backups.md) and [deployment guide, chapter 09](../dg/09-backups-and-restore.md).

On staging (24 Dec, routing off, network time of about 115 ms included) `search_trips` p95 was 476 ms against the 300 ms target; how many rows those searches returned was not recorded ([record](../../evidence/load/2026-12-24-staging-reads.md)).

TODO(docs): the load-test report against the targets and the restore time measured on a host (B101, B108).
