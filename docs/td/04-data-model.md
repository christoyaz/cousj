# 04 · Data model

> Sources: design 01 §3.2, design 02, generated (the ERD and the table catalogue, 09 §9.3). Written at: B16 (the roles and schemas, read from the vendored init scripts, 01 §3.2), B51 (core, with the PostgreSQL requirements), B105 (complete); a PR that changes the model updates it (09 §3.6). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## PostgreSQL requirements

PostgreSQL 17 is the only database management system, in every environment. The supported image is `supabase/postgres:17.12.0.002`, pinned by digest (`infra/compose/images.lock`). Keycloak in local and CI runs keeps a throwaway file database; on staging it has its own database on the same server.

| Extension                           | Use                                       | Licence ([design 01 §3.2](../design/01-architecture.md), read Wed 7 Oct 2026) |
| ----------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------- |
| `postgis`                           | Points, lines, areas                      | GPL-2.0-or-later (used through SQL, not linked into our code)                 |
| `btree_gist`, `pg_trgm`, `unaccent` | Overlap constraints and text search       | PostgreSQL (contrib)                                                          |
| `pg_cron`                           | Scheduled jobs                            | PostgreSQL                                                                    |
| `pg_net`                            | Calls from the database to Edge Functions | Apache-2.0                                                                    |
| `supabase_vault`                    | Keys and internal secrets                 | Apache-2.0, with BSD-style parts                                              |
| `pgtap`                             | Tests only                                | BSD-style                                                                     |

The first four rows of extensions are created by migrations (`20261018013000_b03a_baseline.sql` and later); Vault ships enabled in the image.

### Roles and schemas

| Role                         | Privileges                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| `anon`                       | `get_public_config()` only                                                                   |
| `authenticated`              | Column-level `SELECT` under RLS; `EXECUTE` on client and `admin_*` RPCs; no writes to tables |
| `service_role`               | Edge Functions, through `svc` RPCs                                                           |
| `postgres`, `supabase_admin` | Owners: migrations, jobs, deploy settings                                                    |

The image and upstream's init scripts also create the platform roles (such as `authenticator` and `supabase_auth_admin`).

| Schema                                                       | Holds                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------- |
| `public`                                                     | Member-facing tables under RLS, and RPCs                |
| `private`                                                    | System tables and helper functions; not exposed by REST |
| `svc`                                                        | Service-only functions; no tables                       |
| `extensions`, `auth`, `storage`, `realtime`, `vault`, `cron` | Platform                                                |

### Settings

The compose file sets slow-statement logging at 1,000 ms and stops parameter values from being logged (`infra/compose/docker-compose.cousj.yml`). `deploy.sh` sets the `app.*` settings listed in [03](03-environments-and-configuration.md#where-configuration-lives).

### A database managed by the university

The default is the dedicated PostgreSQL shipped in the compose stack. An external PostgreSQL 17 would need every extension above and the right to create the platform roles and schemas. **This option is untested.**

## Schema

The generated [entity-relationship diagram](../generated/erd.md) lists every column: 66 tables (43 in `public`, 19 in `private`, 4 in `wallet`) and 117 foreign keys on Fri 1 Jan 2027. The `wallet` schema holds extra 6's accounts, journals, ledger lines and holds of test money, and the API does not expose it ([SD 11](../sd/11-money.md)). Each column's purpose and classification is in [data-inventory.yaml](../data-inventory.yaml), and as generated tables in [the data inventory](../generated/data-inventory.md) (`tools/docs/inventory.ts`), which serves as the table catalogue.

| Group                         | Tables (`public` unless noted)                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity                      | `profiles`, `profile_private`, `user_roles`, `attestations`, `consents`, `legal_documents`, `push_tokens`; `private.identity_links`, `private.session_sso`, `private.home_points`                                            |
| Reference                     | `campuses`, `faculties`, `places`, `holidays`, `app_settings`                                                                                                                                                                |
| Trips                         | `trips`, `trip_stops`, `trip_series`, `trip_series_exceptions`, `trip_changes`; `private.route_quotes`, `private.route_cache`, `private.series_trip_times`                                                                   |
| Matching                      | `ride_requests`, `passenger_requests`, `bookings`, `series_bookings`; `private.pickup_codes`                                                                                                                                 |
| Trip day                      | `arrival_events`, `live_sessions`, `reliability_events`, `disputes`, `ratings`                                                                                                                                               |
| Messages                      | `conversations`, `messages`, `notifications`; `private.notification_outbox`                                                                                                                                                  |
| Safety                        | `blocks`, `reports`, `moderation_actions`; `private.banned_subjects`                                                                                                                                                         |
| Operations                    | `data_exports`; `private.audit_log`, `private.job_runs`, `private.idempotency_keys`, `private.rate_limit_counters`; `private.audit_checkpoints`, `private.audit_bridges`, `private.host_status`, `private.storage_deletions` |
| Extras (cars, prices, Impact) | `vehicle_models`, `vehicles`, `fuel_prices`, `electricity_prices`, `fx_rates`, `pricing_settings`, `impact_records`; `private.impact_steps`                                                                                  |
| Extras (comforts)             | `notification_preferences`, `saved_searches`, `conversation_members` (group chat); `private.place_names`                                                                                                                     |

Conventions: ids are random UUIDs; instants are `timestamptz`; distances are metres and durations seconds; points are `geography(Point,4326)`; closed sets are enum types. The migrations create three private storage buckets: `exports` (ZIP, at most 20 MB), `avatars` (profile photos, extra X1) and `fuel-snapshots` (copies of the fetched price pages, at most 2 MB).

## Enum types

66 enum types are defined in `public` by the migrations. The state-bearing ones:

| Type                       | Values                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `trip_status`              | scheduled, boarding, in_progress, arrived, completed, cancelled, lapsed                                                            |
| `booking_status`           | confirmed, boarded, completed, no_show, driver_no_show, disputed, cancelled_by_passenger, cancelled_by_driver, cancelled_by_system |
| `ride_request_status`      | pending, accepted, declined, withdrawn, expired, cancelled                                                                         |
| `passenger_request_status` | open, matched, cancelled, expired                                                                                                  |
| `series_status`            | active, paused, ended                                                                                                              |
| `report_status`            | open, in_review, escalated, actioned, dismissed                                                                                    |
| `dispute_status`           | open, decided, withdrawn                                                                                                           |
| `late_status`              | on_time, half, full, not_measured                                                                                                  |
| `export_status`            | requested, building, ready, expired, failed                                                                                        |

The rest are in `supabase/migrations` and, as TypeScript unions, in `packages/api-client/src/database.types.ts`.

## Access rules

Every table has row level security. The expected cell for each persona, table and operation is in `security/rls-matrix.yaml`, and each function's callers are in `security/rpc-matrix.yaml`; pgTAP tests are generated from them (`pnpm rls:gen`, `pnpm db:test`; `supabase/tests/rls/`, `supabase/tests/rpc/`).

## Retention

The design's schedule is [02 §10.1](../design/02-data-model.md). On main the nightly `privacy-retention` job (`private.job_privacy_retention`, 00:15 UTC) runs one step for each row below, each in its own block, so a failed step does not stop the rest. Day periods are counted in hours and months are Beirut calendar months. Tests are in `supabase/tests/database/`.

| Data                                                                          | Rule                                                                                                                                                                                     | Test                      |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Data exports                                                                  | The file lives 24 h (an hourly job removes files); an expired export's row goes 30 days later, a failed one 30 days after it was asked for                                               | `78-privacy-retention`    |
| Sign-in records of ended sessions                                             | Deleted                                                                                                                                                                                  | `78-privacy-retention`    |
| Rate-limit counters; idempotency keys                                         | 48 h after their window; 7 days                                                                                                                                                          | `78-privacy-retention`    |
| Sign-in service log (e-mails, client addresses)                               | 30 days                                                                                                                                                                                  | `90-retention-signin-log` |
| Chats and their messages                                                      | 30 days after the trip's window ends; held while an open report names the thread or a contest of the trip is open, and a reported thread until 30 days after its last report closes      | `81-retention-chat`       |
| Exact places of past trips (stop points, pickup points, home pin, route line) | 30 days after the trip ends                                                                                                                                                              | `83-retention-trip-data`  |
| Saved route calculations; unused cached routes                                | 24 h; 30 days                                                                                                                                                                            | `83-retention-trip-data`  |
| Passenger pins                                                                | 7 days after the time asked for, unless a pending invite names the pin                                                                                                                   | `83-retention-trip-data`  |
| Ended repeating trips                                                         | Home pin, route line and the series itself go 30 days after it ends                                                                                                                      | `83-retention-trip-data`  |
| Ride requests that came to nothing                                            | 30 days                                                                                                                                                                                  | `83-retention-trip-data`  |
| Live-location sessions and arrival events                                     | 30 days after the trip, unless a contest or report on it is open                                                                                                                         | `83-retention-trip-data`  |
| Standing weekly seats                                                         | Pickup 30 days after the seat ends; the seat 12 months after                                                                                                                             | `88-series-retention`     |
| Sent, dead or cancelled pushes; inbox notices; push tokens not seen           | 7 days; 90 days; 90 days                                                                                                                                                                 | `84-retention-records`    |
| Settled contests and reliability marks                                        | 12 months                                                                                                                                                                                | `84-retention-records`    |
| Closed reports with their evidence; ended sanctions                           | 12 months                                                                                                                                                                                | `90-retention-reports`    |
| Consents of a deleted member                                                  | 12 months after the deletion                                                                                                                                                             | `91-retention-consents`   |
| Finished trips                                                                | Member ids taken off the trip, bookings and requests, stops and change history deleted, after 12 months; a trip that still has a report or contest row is left whole until those rows go | `82-retention-history`    |
| Job records; past holidays                                                    | 90 days; 2 years                                                                                                                                                                         | `85-retention-reference`  |
| Archived cars                                                                 | 12 months after archiving                                                                                                                                                                | `88-vehicles`             |

Requests, ended series and weekly seats of a trip cancelled for safety are kept until the 12-month step has removed that trip's driver; their exact points still go at 30 days.

Free text on an old trip (request notes, cancellation reasons) is not touched by the 12-month step.

Account deletion is built in the database, with an app screen and no web page ([identity and access](07-identity-and-access.md#account-deletion)). Decided by the project owner on Wed 23 Dec 2026: the member's seats and trips are cancelled and the member is signed out at once; a driver in the middle of a trip can finish it; a goodbye message is shown and no e-mail is sent; the deletion is done by day 10; an open dispute is kept without the name; a test-wallet balance does not block it ([decisions log](../decisions-log.md), 23 Dec).

The audit log is purged after 12 months behind a checkpoint of its hash chain (`private.purge_audit_log`; no row is old enough before late 2027).

## Migrations

Forward-only files in `supabase/migrations`, named `<timestamp>_<step>_<slug>.sql`, never edited after merge (`tools/checks/migrations-immutable.ts`). A deploy applies each in one transaction. Reference rows arrive by migration: campuses and the holiday calendar (`20261222160000_b23_reference_rows.sql`) and the faculty list (`20261223080000_b23_faculty_rows.sql`, `87-faculties-reference.test.sql`).
