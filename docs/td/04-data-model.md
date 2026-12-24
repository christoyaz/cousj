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

The generated [entity-relationship diagram](../generated/erd.md) lists every column: 42 tables (31 in `public`, 11 in `private`) and 75 foreign keys at this commit. The `wallet` schema of the design does not exist (extra 6, not built). Each column's purpose and classification is in [data-inventory.yaml](../data-inventory.yaml), and as generated tables in [the data inventory](../generated/data-inventory.md) (`tools/docs/inventory.ts`).

| Group      | Tables (`public` unless noted)                                                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity   | `profiles`, `profile_private`, `user_roles`, `attestations`, `consents`, `legal_documents`, `push_tokens`; `private.identity_links`, `private.session_sso` |
| Reference  | `campuses`, `faculties`, `places`, `holidays`, `app_settings`                                                                                              |
| Trips      | `trips`, `trip_stops`, `trip_series`, `trip_series_exceptions`, `trip_changes`; `private.route_quotes`, `private.route_cache`                              |
| Matching   | `ride_requests`, `passenger_requests`, `bookings`; `private.pickup_codes`                                                                                  |
| Trip day   | `arrival_events`, `live_sessions`, `reliability_events`, `disputes`                                                                                        |
| Messages   | `conversations`, `messages`, `notifications`; `private.notification_outbox`                                                                                |
| Safety     | `blocks`, `reports`, `moderation_actions`; `private.banned_subjects`                                                                                       |
| Operations | `data_exports`; `private.audit_log`, `private.job_runs`, `private.idempotency_keys`, `private.rate_limit_counters`                                         |

Conventions: ids are random UUIDs; instants are `timestamptz`; distances are metres and durations seconds; points are `geography(Point,4326)`; closed sets are enum types. The one storage bucket the migrations create is the private `exports` bucket (ZIP, at most 20 MB).

## Enum types

48 enum types are defined in `public` by the migrations. The state-bearing ones:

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

The design's schedule is [02 §10.1](../design/02-data-model.md). On main, the nightly `privacy-retention` job (`20261222230000_b43_privacy_retention.sql`, `20261222440000_b43_retention_chat.sql`, `20261222600000_b43_retention_history.sql`) does only this:

| Data                          | Rule                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data exports                  | Expired when the file's day is over; the row is deleted 30 days later. An hourly function removes the files                                                                                                                                                                                                                                                 |
| SSO records of ended sessions | Deleted                                                                                                                                                                                                                                                                                                                                                     |
| Rate-limit counters           | 48 hours after their window                                                                                                                                                                                                                                                                                                                                 |
| Idempotency keys              | After 7 days                                                                                                                                                                                                                                                                                                                                                |
| Chats and their messages      | Deleted 30 days after the trip's window ends, unless an open report names the thread or a contest of it is open; a held thread 30 days after its last report closes, and kept while no report dates that (`81-retention-chat.test.sql`)                                                                                                                     |
| Finished trips                | 12 months after the trip ended: driver, passengers and requesters are taken off the trip, its bookings and requests, and its stops and change history are deleted. A trip with any report or contest row, or an unfinished seat or request, is left whole. Free text (request notes, cancellation reasons) is not touched (`82-retention-history.test.sql`) |

Records of failed exports are to be kept 30 days (decided Wed 23 Dec 2026, **not built**: the job never deletes failed rows). Account deletion is half built. The database part of the request is built (`request_account_deletion`, `get_deletion_blockers`, `supabase/migrations/20261222410000_b43_account_deletion_request.sql`); the database erasure function (`svc.delete_account`, `20261223480000_b43_delete_account.sql`) is built but nothing calls it yet; the day-10 job, its Edge Function and the app screens are **not built** (step B43). Decided by the project owner on Wed 23 Dec 2026: the member's seats and trips are cancelled and the member is signed out at once; a driver in the middle of a trip can finish it; a goodbye message is shown and no e-mail is sent; the deletion is done by day 10; an open dispute is kept without the name; a test-wallet balance does not block it ([decisions log](../decisions-log.md), 23 Dec).

**Not built yet (step B43):** clearing pins and route lines, deleting old requests, live sessions and arrival events, and purging notifications, moderation, reliability and audit rows.

The app's "What CoUSJ keeps about you" screen already states some of these periods (for example chats deleted after 30 days, trips kept without the name after 12 months; `privacy.keeps.*` in `packages/i18n/en.json`). The chat period is now enforced, except that an open contest also holds a chat, which the screen does not say. "Kept without your name after 12 months" does not hold for a trip that has a report or contest row: it keeps the ids until the moderation retention exists.

TODO(docs): the full retention table as built, when the remaining sub-steps of B43 land.

## Migrations

Forward-only files in `supabase/migrations`, named `<timestamp>_<step>_<slug>.sql`, never edited after merge (`tools/checks/migrations-immutable.ts`). A deploy applies each in one transaction. Reference rows arrive by migration: campuses and the holiday calendar (`20261222160000_b23_reference_rows.sql`) and the faculty list (`20261223080000_b23_faculty_rows.sql`, `87-faculties-reference.test.sql`).
