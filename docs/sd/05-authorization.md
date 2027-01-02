# 05 · Authorization

> Sources: 08 §24 (chapter 5); 08 §6, §7; `security/rls-matrix.yaml`, `security/rpc-matrix.yaml` (⚙ by `tools/docs/rls.ts` and `tools/docs/rpc.ts`; 09 §9.3 names `security/rls-gen.ts --docs`). Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Roles and states

| Kind           | Values                                    | Rights                                                      |
| -------------- | ----------------------------------------- | ----------------------------------------------------------- |
| Member role    | student, teacher, staff (PSG)             | None. Stored for totals, never shown to members             |
| Verified mark  | earned once                               | None. A displayed fact                                      |
| Privilege      | `moderator`, `admin` (includes moderator) | `user_roles` only, granted and revoked by an admin, audited |
| Account status | active, suspended, banned, deleting       | Checked by the functions                                    |

The first admin is created on the host by `infra/scripts/bootstrap-admin.sh` from the tenant and object id, never from an e-mail or a screen.

## Rules

| Rule | Statement                                                                             | Shown by                                            |
| ---- | ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| AZ-1 | Only `public` and `svc` (server key only) are meant to be exposed                     | `supabase/config.toml`; see the gap below           |
| AZ-2 | Row-level security (RLS) on every table                                               | generated structure test in `supabase/tests/rls/`   |
| AZ-3 | The anonymous role executes `get_public_config()` and nothing else of ours            | `supabase/tests/database/09-member-places.test.sql` |
| AZ-4 | No client insert, update or delete on any table; every write is a function            | the same file; `rls-matrix.yaml` (`deny_writes`)    |
| AZ-5 | Privileged functions use an empty `search_path` and take the caller from `auth.uid()` | the same file; `tools/checks/sql-conventions.ts`    |
| AZ-6 | Roles are read live from `user_roles`, never from the token                           | `private.has_role`, `private.require_staff`         |
| AZ-9 | A hidden object answers `not_found`, so a block or an unknown id look the same        | RPC matrix                                          |

**Gaps against the design.** `graphql_public` is still in the list of exposed schemas and no migration disables the GraphQL extension; the same grants and RLS apply to it, but the design's "disabled" is not met. The API's row cap is 1000, not the designed 100. Turning off the API description in production is not configured.

## The permission matrices

Two files are the source of truth for who may do what:

- [`security/rls-matrix.yaml`](../../security/rls-matrix.yaml): per table and column, which fictitious persona reads which rows, and the Realtime topics;
- [`security/rpc-matrix.yaml`](../../security/rpc-matrix.yaml): per function, who is allowed and which error everyone else gets.

`security/rls-gen.ts` turns the table and function rows into pgTAP tests (`supabase/tests/rls/`, `supabase/tests/rpc/`); who receives on a topic is tested by hand-written files, among them `supabase/tests/database/12-realtime`, `20-trip-read`, `35-conversation-topic`, `49-live-topic`, `53-purged-thread-reads`, `64-trip-participant`, `104-group-chat`. CI fails if the generated tests are stale, if they fail, or if a table or function is missing from the matrices (`security/matrix-coverage.ts`). A canary run gives one test table a wrong policy and must fail. Splinter lints run in the same job.

A catalogue of the functions of the matrix (127 member, 60 console and 32 server functions on Sat 2 Jan 2027) is generated in [docs/generated/rpc-catalogue.md](../generated/rpc-catalogue.md) (`tools/docs/rpc.ts`); it shows what each test persona is expected to get, not a run’s results. The table and topic matrix is generated in [docs/generated/rls-matrix.md](../generated/rls-matrix.md) (`tools/docs/rls.ts`), also as what is expected. The design asks for the results of the latest run here too; that is **not built**, as no generator writes them. CI runs the generated and the hand-written database tests in the `db` job of each pull request; one dated run is [run 51972275661](https://github.com/christoyaz/cousj/actions/runs/51972275661) on `3e77e3898` (Sat 26 Dec 2026: `Files=520, Tests=21418`, `Result: PASS`, all database tests together).

Attack tests on top of the matrices are listed in [`security/pt-coverage.yaml`](../../security/pt-coverage.yaml) ([chapter 16](16-security-testing-and-evidence.md)).

## Visibility per table

| Data                                                | Who can read it                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Profiles                                            | Oneself; others only in a ride context. No list or search by name for members                                                                                                                                                                                                                                                                                      |
| Account state, consents, attestations               | Oneself                                                                                                                                                                                                                                                                                                                                                            |
| Identity links (tenant, object id, e-mail)          | No client. Staff functions return the e-mail to an admin only                                                                                                                                                                                                                                                                                                      |
| Trips                                               | The driver and members linked to the trip; others only through `search_trips`                                                                                                                                                                                                                                                                                      |
| Stops                                               | The driver, and participants under the conditions of the current policy; others see areas through functions                                                                                                                                                                                                                                                        |
| Passenger pins                                      | The owner; a driver who invited them. The exact point is not granted to any client role                                                                                                                                                                                                                                                                            |
| Requests, bookings                                  | The passenger and the driver, hidden across a block                                                                                                                                                                                                                                                                                                                |
| Conversations, messages                             | The two participants, until the retention date; a removed message is no longer shown to them (its author still finds it in their own data export). Moderators have no row access to these tables: they read a report's frozen evidence, and the conversation attached to a report only through `admin_get_report_conversation` (reason, 20 calls an hour, audited) |
| Reports                                             | The reporter (status only). The frozen evidence only through a staff function, audited                                                                                                                                                                                                                                                                             |
| Moderation actions                                  | The person concerned, without the internal reason or the moderator                                                                                                                                                                                                                                                                                                 |
| Pickup code                                         | Shown to the seat’s passenger only; the driver’s trip answer does not hold it (`41-pickup-code.test.sql`, `49-get-trip-seat-code-state.test.sql`)                                                                                                                                                                                                                  |
| Live sessions                                       | The driver, and booked passengers while active                                                                                                                                                                                                                                                                                                                     |
| Audit log                                           | No client; append-only and hash-chained                                                                                                                                                                                                                                                                                                                            |
| Cars (extra 1, off)                                 | The owner; members in a ride context while the car is not archived. No client role reads the plate column                                                                                                                                                                                                                                                          |
| Fuel, electricity and exchange rates (extra 3, off) | Members, approved and replaced values only                                                                                                                                                                                                                                                                                                                         |
| Impact records                                      | The passenger of the booking                                                                                                                                                                                                                                                                                                                                       |

The wallet tables belong to extra X6, partly built and switched off. No client has a grant on them; a member reads their own test wallet through three functions ([chapter 11](11-money.md)).

## Ride context

`private.in_ride_context` decides whether one member may see another's card. It is false across a block, and false for a viewer who is not an active member or a subject who is suspended, banned or being deleted. Otherwise it needs a pending request between them, a conversation not yet past retention, or a shared trip with a live or recently (24 h) cancelled booking.

## Open visibility inside USJ: the guard rails

A searching member sees the driver's route and the departure point before acceptance. The limits are:

- an active member only, an open campus, a pin within the allowed distance, a direction and a time inside the publishing window;
- at most 20 results, with no paging beyond;
- per-user 10-minute and daily limits on both searches, per-IP limits at the edge;
- stops shown as approximate areas with no names until acceptance (the setting can be changed by an admin);
- blocked, suspended and banned members excluded.

The server lists members over the daily search-volume limit (`admin_list_search_flags`); the console shows them on its "Unusual searching" page. Exact points of a past trip are deleted 30 days after it ends (`83-retention-trip-data`). The departure pin is shown exactly.

## Blocks

`block_user` requires a shared history, else it answers `not_found`. It hides the pair from each other's searches, withdraws pending requests and invites, cancels shared future bookings as system cancellations, makes their chat read-only and refuses new joins to the live topic. The other member is told of a cancellation, never of the block. Unblocking restores nothing that was cancelled. Standing (series) bookings do not exist yet.

## Sanctions

| Capability                     | Suspended (7 or 30 days)                                                                            | Banned                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Search, publish, request, chat | No                                                                                                  | No                                                       |
| Own data and export            | Yes                                                                                                 | Yes                                                      |
| Future trips and bookings      | Those that start before the suspension ends are cancelled by the system; repeating trips are paused | Cancelled by the system; series ended                    |
| Staff roles                    | Not usable                                                                                          | Revoked                                                  |
| Sessions ended                 | Built (#860); a token already issued lives up to an hour                                            | Built (#860); a token already issued lives up to an hour |

A moderator may warn or suspend; only an admin with a fresh sign-in may ban or lift a ban. A reason is required and the action is audited.

## Staff functions

Each `admin_*` function except `admin_whoami` starts with `private.require_staff`: a live role in good standing, the second factor unless the database owner turned it off, and a sign-in within 8 hours. `admin_whoami` answers only about the caller.

## Realtime

Only private channels are allowed (`infra/realtime/tenant.json`; a database trigger installed by `deploy.sh` keeps it so). Policies on `realtime.messages`:

| Topic               | Receives                                    | Sends                  |
| ------------------- | ------------------------------------------- | ---------------------- |
| `user:<id>`         | that member                                 | server only            |
| `trip:<id>`         | participants                                | server only            |
| `conversation:<id>` | the two participants                        | server only            |
| `live:<session id>` | booked passengers (no block) and the driver | the trip's driver only |

Server messages carry identifiers and states, not message text or positions. Tests: `supabase/tests/database/12-realtime.test.sql`, `35-conversation-topic.test.sql`, `49-live-topic.test.sql`, `tools/realtime/user-topic.int.test.ts`. Authorization is checked when a member joins, so roster changes start a new live topic.

## Storage

A second private bucket, `fuel-snapshots` (extra 3, off), holds copies of fetched price pages and no member data. The private bucket `exports` holds a member's own data export. Only the export function writes it, with the server key; the member gets a signed, expiring link. The private `avatars` bucket (extra 1, off) has no client policy: `media-upload` writes a member's own photo, and `get-media-url` signs a 10-minute link for who may see it.
