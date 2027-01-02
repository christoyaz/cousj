# CoUSJ design, section 02: data model and row-level security

**Status:** design v1, Sun 27 Sep 2026, written before any code.
**Campus update, Fri 2 Oct 2026 (S0-18 to S0-33):** version 1 covers every USJ campus (S0-30), so `campuses` is seeded with the 9 researched rows, all active, and the one-active-campus limit is gone; `campuses.geofence` may be null (no OSM outline: section 04's 300 m circle) and gains `aliases`; "Where to?" recent campuses are derived from the member's own rows (`get_my_recent_campuses()`, no new column); the member role (`profiles.badge`) is console-only and never granted to members (S0-19, open question DQ-6); faculty is optional and member-entered, no longer part of the onboarding gate (S0-20); search and pin results no longer carry faculty or badge; seeds, fixtures and examples cover several campuses.
**Campus update, verifier fixes, Fri 2 Oct 2026:** DQ-7 now follows section 06 §9.7 (closing a campus is refused while anything is still scheduled to or from it; a temporary stop is a `closure` row of `holidays`); the demo and mock-up driver Karim Haddad is a student, without "Dr" (S0-18), and §14.3 lists the demo-facing personas (new open question DQ-10 for the console staff personas); the `deep_link` CHECK's `|` is escaped so the notifications table renders; §15 gains the campus-update name reconciliation.
**Identity rules, Fri 2 Oct 2026 (S0-34..S0-37):** the earned "Verified" mark replaces S0-19's "USJ verified" on every member (S0-35): new §5.5 derives it at read time (`private.verified_state(uuid)`, `private.is_verified(uuid)`) from `bookings`, `trips`, `reliability_events` and `moderation_actions`, with no column, flag or new index; the member reads of §7.1 return a `verified` boolean beside every other member's full name (S0-34: the app shortens names only on map chips and the stop list), and the reason is staff-only; DM-5, §6.1.1, §11 and §13.3 follow; faculty stays person-card only (S0-36); the pgTAP fixtures of §12.1 gain past trips T3 and T4, bookings B3 and B4 and the confirmed no-show RE1, so U-DRV (Karim Haddad) and U-ACC (Maya Khoury) show the mark and U-PAST (Léa Azar) and U-SUS do not, with the expectations in §12.3 and the demo states in §14.3–§14.4; DQ-6 is settled by S0-37 (the member role is stored for console totals only). Cross-check of the same day: the `private.is_verified` stub ships in build step B26 with section 05's `get_person_card` and `get_my_profile` (§5.5, §13.3; `BUILD-STEPS.md` §0), §7.1 adds `get_my_profile`'s own `verified`, and §13.3 Core-DB-4 schedules T-VER-9 and T-VER-7's X2 and X4 parts as the build steps do.
**Verified as a milestone, Fri 2 Oct 2026 (S0-38):** the student clarified S0-35: "✓ Verified" is a milestone, like Instagram's check, not a score; it shows once a member has completed one ride or one drive in which at least one passenger rode, and it stays for good. §5.5 replaces the read-time derivation with a stored timestamp, `profiles.verified_at` (§6.1.1; not granted to members), set once by the new internal helper `private.mark_verified(uuid, timestamptz)` inside section 03's completion transitions (BK-6, BK-14, TR-8) and never cleared; `private.is_verified` stays as a one-line reader and `private.verified_state` is retired before any code. No-shows, late cancellations, late arrivals, reports and sanctions never remove the mark, and it survives the 12-month pseudonymisation (kept for the account's life, §11). DM-5, §5.1, §7.1, §11, §12.1 (Léa Azar and Tarek Daher now show the mark; Jad Tannous is the new member without it), §12.3, §13.3 (the column and its reader in build step B26, no stub; the setter with the first completions in B38), §14.3–§14.4 (a generated driver with no completed drive keeps both states in search), §16 and the New names follow.
**Live location in the core, Thu 8 Oct 2026 (S0-58):** the student moved the driver's live location, the campus arrival detection and the late-arrival marks from the X2 extra into the core (build steps B38a, B38b and B38c; the refunds stay with the wallet, X6), and X2 keeps only the traffic provider. `live_sessions`, `live_end_reason`, `arrival_flag`, `late_status`, the `geofence` source, the `late_arrival` values of `reliability_kind` and `dispute_subject`, `trips.late_status` / `late_by_s`, `bookings.late_by_s`, the two live RLS helpers and the `live:` Realtime branch are now Core and join migration group Core-DB-5, while X2-DB keeps `private.traffic_api_usage` (§2, §3, §4, §5.4, §6.2.1, §6.3.3, §6.4.5, §6.8, §6.10, §13.3, §14.4, §14.5). Live sharing is a condition to offer rides, so its basis is "necessary to run the trip the driver offers" (`live_location@v2`, §6.10.1); positions are still never stored (DM-10). New column `trips.driver_started_at` (the driver's own Start trip tap, §6.3.3), returned by `get_trip` and, with the passenger's pickup times, by section 05's `get_home` and the search results, so the app can show the 4-minute pickup range and "Ride hasn't started yet" (§7.1); the `live:` payload becomes v2 with every remaining stop's ETA (§7.2).
**Precedence:** the brief (`00-brief-verbatim.md`) and its addendum (`00-brief-addendum-2026-10-07.md`, added Wed 7 Oct 2026) > `APP-CONCEPT.md` v2 > this section **for names** > `research/*` and `PLAN.md` v4 (their week and hour structure is superseded). This section **owns the final table, column, enum, index and policy names**. Behaviour belongs elsewhere: section 03 (domain logic) owns RPCs, state machines and jobs; section 04 matching and the price formula; section 06 the console's `admin_*` contracts; section 08 (security) the authorization model and the test strategy. Where those sections proposed a different name, §15 gives the final one.
**Scope:** every table (purpose, columns, keys, indexes, RLS, grants, retention, data-inventory tag), the helper functions that encode the privacy rules, the Realtime and Storage rules, the ERD, the pgTAP persona matrix, the migration strategy and the seed design.
**Evidence tags:** [V] verified at the cited source (URLs in §17), [I] inferred or our design choice, [U] unknown, settled by a named spike before code depends on it.
**Build-order tags:** **P1** Phase 1 foundations · **Core** Phase 2 · **X1 … X7** Phase 4 extras (X1 photo + car, X2 traffic provider (live location, arrival detection and late-arrival marks are Core since S0-58), X3 pricing + Impact USJ, X4 ratings + reliability counts, X5 Urgence, X6 wallet, X7 comforts). A table or column tagged Xn is created by that extra's migration, never earlier (§13).

---

## 0. The rules this model enforces (read first)

| # | Rule | How the database enforces it |
|---|---|---|
| DM-1 | **Postgres is the only enforcement point.** RLS is enabled on every table in every schema we own, and no client writes any table directly | `enable row level security` everywhere (section 08 AZ-2); **no `INSERT`/`UPDATE`/`DELETE` grant to `anon` or `authenticated` on any table** (AZ-4); every state change is a `SECURITY DEFINER` RPC with `set search_path = ''`, an explicit caller check and row locks (section 03 §1.1); the console writes only through `admin_*` RPCs (section 06 R-2); photos are uploaded by an Edge Function, not by the client (§7.3) |
| DM-2 | **`anon` can do almost nothing.** The single anon-callable object is the read-only `get_public_config()` (section 01), which returns only `app_settings` rows with `visibility = 'public'` (the IdP choice and the minimum app version, needed before sign-in) | No table, view, sequence or schema grant to `anon`, except `usage` on `public`, which the one function grant needs (B11a round 2); one function grant; pgTAP T-GRANT-1 lists everything `anon` can touch and expects exactly that function (section 08 AZ-3 is amended by this one exception, §15) |
| DM-3 | **Explicit grants only.** Supabase stopped auto-granting `select/insert/update/delete` on new `public` tables to `anon`, `authenticated` and `service_role` (new projects from 30 May 2026, every project from 30 Oct 2026) [V] | The baseline migration also revokes the old defaults, so the CLI stack, CI and the self-hosted image (section 01 AR-1) behave the same whatever their defaults [I]; then every table gets column-listed `SELECT` grants only |
| DM-4 | **Four schemas of ours.** `public` = what PostgREST exposes to members (RLS-protected reads, client RPCs, `admin_*` RPCs); `svc` = service RPCs, exposed, `usage` for `service_role` only; `private` = server-only tables, helpers and jobs; `wallet` = the ledger (X6). `private` and `wallet` are never exposed | PostgREST `db-schemas = public, svc`; `pg_graphql` not installed (AZ-1) |
| DM-5 | **No member directory.** A member's full name, photo and car are visible to another member **only inside a ride context** (search results, requests and invites, the trip page, chat); the faculty, when the member has set one, only on the person card inside that context (S0-20, confirmed by S0-36); the member role (badge) **never** (S0-19; stored for console totals only, S0-37). The only trust mark is the earned **"Verified"** (S0-35, §5.5): a milestone stored once as `profiles.verified_at` and kept for good (S0-38), which members receive only as the boolean `verified`; being a USJ member is stated once as plain text ("Signed in with a USJ account"), never as a badge | `profiles` RLS calls `private.rls_in_ride_context(id)` (§5.3, section 08 §6.4); `profiles.badge` is not granted to `authenticated`; search and pin results embed the few card fields themselves (name, photo, car, the `verified` boolean; no faculty, no badge); `profiles.verified_at` is not granted to `authenticated` either, and only `private.mark_verified` writes it (§5.5); no RPC lists or searches people (the console's `admin_search_users` is staff-only and audited) |
| DM-6 | **Routes and stops are open inside USJ, but not pageable.** Any active member sees a published trip's route and ~~exact stops~~ its stops *(amended Sat 28 Nov 2026, B30 part 1a: the two ends exact and each pickup or drop-off as an area, S0-95, 08 V-9)* through `search_trips` (≤ 20 results per call, rate-limited, no pagination: section 08 V-1..V-10); stop **owners' names** appear only for the people in that car | `trips` and `trip_stops` rows are directly readable only by people linked to the trip; the search RPC returns strangers' trips with anonymised stops *S0-92 (Mon 12 Oct 2026): `search_trips` returns stops **snapped** before acceptance (08 V-9's `visibility.stops_before_acceptance` default is now `snapped`); exact coordinates only to the people in the car (08 V-4).* *S0-95 (Tue 13 Oct 2026): before acceptance a stop is returned as an **area** (a shifted centre and a radius of 100–250 m, merged stops with a count), not a point (08 V-9 `area`).* *Amended Sat 28 Nov 2026 (B30 part 1b, review round 1; waits for the student, doc item 19 (j)): an area is the grid cell of 0.00225° latitude by 0.0027° longitude (about 250 m) a stop falls in, one per cell and kind with the count of its stops, its centre the cell's centre moved 20–60 m at an angle, both read from md5 of the cell's two numbers (never a stop's), its radius always 250 m (08 V-9 as built); the centre depends on the cell only, so it may by chance fall on a rider's pin, which reveals nothing; S0-95's "never at the centre" is no longer a guarantee (review round 2).* *Amended Tue 8 Dec 2026 (B30 part 1b, the student's Q33 of Tue 8 Dec 2026 and its council): an area is the cell of 0.0037° × 0.0045° (busy towns) or 0.0074° × 0.0090° (elsewhere) a stop falls in, its centre 26 m outside the cell, never on a pin, its radius 500 m or 1,000 m (08 V-9 as amended).* *S0-96: passenger request pins likewise reach drivers as areas with the name, never as exact points, until the passenger accepts an invite.* |
| DM-7 | **Blocked members never see each other**, in either direction, anywhere | Every social branch excludes `private.rls_block_set()`; RPCs refuse any new link between blocked members; `block_user` ends shared future bookings and closes shared conversations (section 03 DL-9, section 08 §6.6) |
| DM-8 | **Suspended and banned members** keep their own data, the privacy centre, withdrawals and contests; nothing social | Own-row branches never check standing; every other branch requires `private.rls_active_member()` (section 08 §6.7) |
| DM-9 | **Staff read through RPCs, never through RLS.** No policy has a moderator or admin branch; every console read is an audited `admin_*` DTO (section 06 R-4, section 08 §6.3) | pgTAP: as `MOD` and `ADM`, a direct `select` on any member table returns only their own rows |
| DM-10 | **No live-location coordinate is ever stored.** Arrival evidence is coarse buckets only | `live_sessions` and `arrival_events` have no geo column and nothing named `lat%`, `lng%`, `lon%` or `coord%` (pgTAP T-GEO-1); `arrival_events.evidence` has a whitelist CHECK (§6.10.2) |
| DM-11 | **Money is exact and append-only.** Integer US-cent `bigint` amounts (`_minor`), double-entry journals that sum to zero, balances changed only by the ledger trigger, no overdraft, a hash chain | CHECK constraints, a deferred constraint trigger, an append-only trigger, a transaction-local guard setting (§6.12) |
| DM-12 | **Append-only history.** `audit_log`, `wallet_journals`, `wallet_ledger`, `moderation_actions`, `consents`, `arrival_events`, `pricing_settings`, `trip_changes` never change; only the retention job may delete (one more caller, B43 25 Dec 2026: the trigger that clears a deleted driver's words deletes and re-inserts that driver's `trip_changes` rows with their notes and place names cleared, under the same transaction-local setting. Exception: `pricing_settings` has its own trigger, `private.pricing_settings_append_only()`, which refuses a retention job's deletes too and lets only `created_by` become null) | `private.forbid_update_delete()` trigger + `revoke update, delete, truncate` from every API role; `audit_log` and `wallet_ledger` also carry `prev_hash`/`row_hash` (section 08 §10.3, §13.4) |
| DM-13 | **Retention is code.** Every personal field has a retention rule run by a `pg_cron` job that calls a `private.job_*` function taking `p_now` (testable) | §10 (with section 03 §6 and section 08 §20.7) |
| DM-14 | **Test-first and inventoried.** Every policy row is a line in `security/rls-matrix.yaml` (section 08 §7.2), generated into pgTAP; every column is a line in `docs/data-inventory.yaml`; CI fails on a missing line | §11, §12 |

---

## 1. Conventions

### 1.1 Platform
- **Postgres 17 + PostGIS 3.3.7** on the Supabase image; pg_cron 1.6.4; pgTAP 1.3.3 [V, supabase/postgres `versions.json`]. PostGIS 3.3 has no `geography` overload of `ST_LineLocatePoint`, so ordering along a route casts to `geometry` (research 03 §5.3 [V]).
- Extensions (schema `extensions`): `postgis`, `btree_gist` (uuid + range exclusion constraints), `pg_trgm`, `unaccent`, `pg_net`; `pg_cron` in `cron`; `supabase_vault` for the ban and chain keys (section 08 §13.3); `pgtap` only under `supabase test db`.
- Postgres 17 has no built-in `uuidv7()` (it arrives in Postgres 18) [I]. Entity ids are `uuid default gen_random_uuid()` (unguessable in deep links); append-only logs use `bigint generated always as identity`. At about 15,000 accounts random-uuid index locality does not matter [I].
- Database-level settings (GUCs), set by the deploy script, never by the console (section 01 §21, section 06): `app.env` (`local`, `ci`, `staging`, `production`), `app.auth_allowed_providers`, `app.auth_allowed_tids`, `app.auth_allowed_email_domains`, `app.staff_mfa_required`.

### 1.2 Naming and types
| Kind | Rule | Example |
|---|---|---|
| Tables | lowercase snake_case, plural, from the shared list where it has one | `trip_stops` |
| Foreign keys | `<entity>_id`; people are `<role>_id` | `driver_id`, `passenger_id` |
| Instants | `timestamptz`, suffix `_at` (`effective_ts` keeps research 12's name) | `departure_at` |
| Local dates / times | `date` / `time` in the trip's zone, prefix `local_` or the words `date` / `_on` | `occurrence_date`, `local_departure_time`, `starts_on` |
| Money | `bigint` minor units (US cents), suffix `_minor`; currency `char(3)`, `'USD'` only in v1 | `price_locked_minor` |
| Lebanese pounds | `bigint`, suffix `_lbp` | `price_lbp_per_20l` |
| Distances / durations | `integer` metres / seconds, suffixes `_m` / `_s` | `detour_s` |
| Consumption | `numeric(7,4)`, L/100 km or kWh/100 km (section 04 §1.1) | `real_l_per_100km` |
| Factors, weights, per-km rates | `numeric(5,3)`, `numeric(3,2)`, `numeric(6,4)` | `peak_factor` |
| Points / lines / areas | `extensions.geography(Point,4326)`, `(LineString,4326)`, `(Polygon,4326)` | `home_pin`, `route_line` |
| Closed sets | Postgres **enum** types in `public`, so `supabase gen types` emits TypeScript unions | `trip_status` |
| Open catalogues | `text` with a format CHECK and a code-side registry (notification types, audit actions) | `'request.created'` |
| Free text | `text` + `private.is_clean_text(x, max)` CHECK; RPCs trim first | `note` ≤ 200 |
| Constraints / indexes / policies | `<table>_<what>_chk`, `<table>_<cols>_idx`, `<table>_<command>` | `trips_select` |

- Every table has `created_at timestamptz not null default now()`; tables whose rows change also have `updated_at`, maintained by `private.touch_updated_at()`.
- Coordinates are rounded to 5 decimals (about 1 m) by the RPC before the point is built (section 04 §1.1).
- `profiles.is_demo` marks seed people; a row is demo data when its owner is. The production config test fails if any demo profile or an identity on `demo.usj.test` / `net.demo.usj.test` exists (§14.6).

### 1.3 Database roles
| Role | Who | Privileges |
|---|---|---|
| `anon` | no session | `EXECUTE` on `get_public_config()` only (DM-2) |
| `authenticated` | members, moderators and admins (the console uses the same auth, section 06) | `SELECT` on the column lists of §6 under RLS; `EXECUTE` on client RPCs and `admin_*` RPCs in `public` (each `admin_*` starts with `private.require_staff(min_role)`, which also checks MFA, section 06); `usage` on `private` and `EXECUTE` on the `private.rls_*` helpers only (§5.1) |
| `service_role` | Edge Functions (`notify-dispatch`, `push-receipts`, `trip-quote`, `search-trips`, `eta-live`, `fuel-price-fetch`, `media-upload`, `get-media-url`, `wallet-topup`, `wallet-withdraw`, `wallet-webhook`, `wallet-reconcile`, `export-my-data`, `export-sweep`, `delete-my-account`, `ops-health` (*as built Wed 23 Dec 2026, B38b: `eta-live` holds no server key; it reads with the driver's own token*); the integration pass replaced `route-compute`, `match-trips` and `match-passengers` with sections 03/04's `trip-quote` and `search-trips`) | `usage` on `svc`, `EXECUTE` on `svc.*`; **no table privileges** (it bypasses RLS, so the function list is its boundary) |
| `postgres` (owner) | migrations, `pg_cron` jobs, SECURITY DEFINER functions | owns everything; RLS is not forced on the owner, so definer functions work [I] |

Column grants apply to every `authenticated` user, staff included; staff-only fields are never granted and are read through audited `admin_*` RPCs (DM-9).

### 1.4 Standard helpers used by CHECK constraints (`private`, immutable)
| Function | Purpose |
|---|---|
| `private.is_clean_text(t text, max int)` | `char_length(t) between 1 and max` and no control characters other than `\n` |
| `private.weekdays_ok(d smallint[])` | non-empty, values 1–7 (ISO, 1 = Monday), no duplicates |
| `private.arrival_evidence_ok(e jsonb)` | the evidence whitelist of §6.10.2 |
| `private.peak_windows_ok(p jsonb)` | at most 6 rush-hour windows, each start before its end, no overlap in one day (§6.11.6) |
| `private.params_ok(p jsonb)` | a flat JSON object ≤ 2 kB whose values are strings, numbers or booleans |
| `private.search_key(a text, b text)` | `lower(unaccent(a ‖ ' ' ‖ b))` through an immutable wrapper, for trigram indexes |
| `private.plate_hint(p text)` | `'•• ' ‖ right(regexp_replace(p, '[^0-9]', '', 'g'), 2)` *(as built Mon 28 Dec 2026, B59: digits only, so the letter never shows)* |

---

## 2. Table catalogue

"Direct SELECT" = rows a signed-in user may read through PostgREST under RLS. No table has client DML (DM-1) and no policy has a staff branch (DM-9). *(new)* = not in the shared name list (see "New names proposed").

| # | Table | Schema | Tag | Direct SELECT | Append-only | Retention (§10) |
|---|---|---|---|---|---|---|
| 1 | `profiles` | public | P1 | self; ride context | – | account life |
| 2 | `profile_private` | public | P1 | self | – | account life |
| 3 | `identity_links` *(new)* | private | P1 | none | – | account life |
| 4 | `session_sso` *(new)* | private | P1 | none | – | end of session |
| 5 | `attestations` | public | P1 | self | – | account life |
| 6 | `user_roles` | public | P1 | self | – | while granted |
| 7 | `consents` | public | P1 | self | yes | account life + 12 months |
| 8 | `legal_documents` *(new)* | public | P1 | published rows | – | indefinite |
| 9 | `faculties` *(new)* | public | P1 | all | – | reference |
| 10 | `data_exports` *(new)* | public | Core | self | – | object 24 h; row 30 days |
| 11 | `banned_subjects` *(new)* | private | Core | none | – | while the ban stands |
| 12 | `campuses` | public | P1 | all | – | reference |
| 13 | `places` | public | P1 | active rows | – | reference |
| 14 | `holidays` *(new)* | public | Core | all | – | 2 years |
| 15 | `route_cache` *(new)* | private | P1 | none | – | 30 days unused |
| 16 | `traffic_api_usage` *(new)* | private | X2 | none | – | 13 months |
| 17 | `trip_series` | public | Core | driver; standing passengers | – | ended + 30 days |
| 18 | `trip_series_exceptions` *(new)* | public | Core | driver; standing passengers | – | 12 months |
| 19 | `trips` | public | Core | driver; participants; pending requesters and invitees; passengers cancelled < 24 h ago | – | pins 30 days; ids 12 months |
| 20 | `trip_stops` | public | Core | driver; participants; pending requesters and invitees (no owner columns) *(Amended Sat 28 Nov 2026 (B31 part 1a, review round 2; decisions log): no row for requesters and invitees; the ends through `get_trip`, §6.3.4)* | – | points 30 days |
| 21 | `trip_changes` *(new)* | public | Core | driver; participants | yes | with the trip |
| 22 | `passenger_requests` | public | Core | owner; drivers who invited from it | – | 7 days after the time needed |
| 23 | `route_quotes` *(new)* | private | Core | none | – | 1 day |
| 24 | `ride_requests` | public | Core | passenger; driver | – | closed: 30 days; accepted: with the booking |
| 25 | `series_bookings` *(new)* | public | Core | passenger; driver | – | ended + 12 months |
| 26 | `bookings` | public | Core | passenger; driver | – | ids 12 months |
| 27 | `conversations` | public | Core | the two members | – | trip end + 30 days (hold) |
| 28 | `messages` | public | Core | the two members | – | trip end + 30 days (hold) |
| 29 | `notifications` | public | P1 | recipient | – | 90 days |
| 30 | `notification_outbox` | private | P1 | none | – | sent + 7 days |
| 31 | `push_tokens` | public | P1 | none | – | until logout / dead token |
| 32 | `blocks` | public | Core | blocker | – | until unblocked |
| 33 | `reports` | public | Core | reporter (status columns) | – | closed + 12 months |
| 34 | `moderation_actions` | public | Core | the target (no reason, no moderator) | yes | sanction end + 12 months |
| 35 | `reliability_events` | public | Core | the subject | – | 12 months |
| 36 | `disputes` *(new)* | public | Core | the parties | – | decision + 12 months |
| 37 | `ratings` | public | X4 | none (calls give totals) | – | account life |
| 38 | `live_sessions` | public | Core (S0-58) | driver; confirmed or boarded passengers while active, unless a block separates them from the driver (§6.10.1) | – | trip end + 30 days (hold) |
| 39 | `arrival_events` | public | Core | driver; the booking's passenger; trip-level events to the trip's passengers | yes | trip end + 30 days (hold) |
| 40 | `vehicle_models` | public | X1 | active rows | – | reference |
| 41 | `vehicles` | public | X1 | owner; ride context (no `plate`) | – | archived + 12 months |
| 42 | `fuel_prices` | public | X3 | approved rows | status-only | indefinite |
| 43 | `electricity_prices` | public | X3 | approved rows | status-only | indefinite |
| 44 | `fx_rates` *(new)* | public | X3 | approved rows | status-only | indefinite |
| 45 | `pricing_settings` | public | X3 | all (cap, author and reason columns hidden) | yes | indefinite |
| 46 | `impact_records` *(new)* | public | X3 | the booking's passenger | – | kept (anonymous once pseudonymised) |
| 47 | `app_settings` | public | P1 | `public` and `member` rows | – | current value |
| 48 | `wallet_accounts` | wallet | X6 | none (RPC) | – | legal (§10.3) |
| 49 | `wallet_journals` *(new)* | wallet | X6 | none (RPC) | yes | legal |
| 50 | `wallet_ledger` | wallet | X6 | none (RPC) | yes | legal |
| 51 | `wallet_holds` | wallet | X6 | none (RPC) | – | legal |
| 52 | `wallet_topups` *(new)* | wallet | X6 | none (RPC) | – | legal |
| 53 | `withdrawals` | wallet | X6 | none (RPC) | – | legal |
| 54 | `wallet_provider_events` *(new)* | wallet | X6 | none | – | 90 days |
| 55 | `wallet_adjustments` *(new)* | wallet | X6 | none | – | legal |
| 56 | `wallet_recon_exceptions` *(new)* | wallet | go-live | none | – | **Not built in v1** (critic pass: in Mock mode the ledger is the money, section 03 §6) |
| 57 | `idempotency_keys` *(new)* | private | Core | none | – | 7 days |
| 58 | `rate_limit_counters` *(new)* | private | Core | none | – | 48 h after its window ends (§6.13.2) |
| 59 | `job_runs` *(new)* | private | P1 | none | – | 90 days |
| 60 | `audit_log` | private | P1 | none (RPC) | yes | 12 months (money actions: legal) |

Supabase-owned objects we add policies to: `realtime.messages` (§7.2). `storage.objects` gets **no** policy for `anon` or `authenticated` (§7.3). Reserved for X7 and designed with it: `saved_searches`, `notification_preferences`, `conversation_members` (group chat).

---

## 3. ERD (text)

```
 auth.users ─1:1─ profiles ─1:1─ profile_private                    private.identity_links (tid + oid unique, e-mail)
   │                │                                                private.session_sso (step-up)   private.banned_subjects
   └─ auth.identities (identity_data.custom_claims: tid, oid)
                    │
   faculties ◄──────┤──► attestations · consents (→ legal_documents) · user_roles · data_exports
                    ├──► push_tokens · notifications ──► private.notification_outbox
                    ├──► blocks (blocker_id, blocked_id)
                    ├──► vehicles (X1) ──► vehicle_models (X1)
                    │
 campuses ◄─────────┼──── trip_series ──1:n── trip_series_exceptions
  │  ▲              │         │ 1:n  materialised ≤ 7 days ahead; holidays skipped
  │  places         │         ▼
  holidays          ├──► trips ──1:n── trip_stops (origin · pickup · dropoff · destination)
                    │     │  │  └─1:n── trip_changes
                    │     │  └──1:n── ride_requests (request | invite) ──0..1── bookings ◄── series_bookings (weekly)
                    │     │                 ▲                                     │ │  1:1 pickup stop
                    │     │   passenger_requests (pins)   private.route_quotes    │ └─1:1── conversations 1:n messages
                    │     ├──1:n── live_sessions                                   │
                    │     └──1:n── arrival_events ────────────────0..1────────────┘
                    │
                    ├──► reports (evidence snapshot) ◄── moderation_actions
                    ├──► reliability_events ◄── disputes ──► bookings
                    └──► ratings (X4, per booking)

 pricing (X3): pricing_settings (versioned) · fuel_prices · electricity_prices · fx_rates ──► trips, bookings (frozen ids)
 impact (X3): bookings 1:0..1 impact_records ──► private.impact_totals (view)
 wallet (X6, schema wallet): bookings 1:0..1 wallet_holds · wallet_journals 1:n wallet_ledger ──► wallet_accounts ◄── profiles
                             wallet_topups · withdrawals · wallet_adjustments ──► wallet_journals; wallet_provider_events; wallet_recon_exceptions
 operations (private): app_settings (public) · audit_log · idempotency_keys · rate_limit_counters · job_runs · route_cache · traffic_api_usage
```

**Account deletion** (after "settle first", section 03 §3.18): deleting the `auth.users` row cascades to `profiles`, which cascades to `profile_private`, `identity_links`, `session_sso`, `attestations`, `user_roles`, `push_tokens`, `notifications`, `blocks`, `data_exports`, `vehicles`, `reliability_events` and the member's own `messages`; it **sets null** `trips.driver_id`, `bookings.passenger_id` and `driver_id`, `ride_requests`, `series_bookings`, `reports`, `ratings`, `disputes`, `wallet.wallet_accounts.owner_id` and `wallet.wallet_holds` party ids (pseudonymised). Append-only tables (`audit_log`, `wallet_journals`, `wallet_ledger`, `moderation_actions`, `arrival_events`, `consents`, `trip_changes`) hold user ids **without a foreign key**, so no cascade updates them; once the profile and its IdP link are gone the uuid points to nobody [I]. A ban survives deletion in `banned_subjects` (an HMAC of `tid ‖ ':' ‖ oid`, section 08 §13.3). *(As built, B43 part 5b, Thu 24 Dec 2026: the completion also sets `trips.home_pin` and `trips.route_line` of the member's trips and the `point` of the stops they own to null, and deletes the ride requests they made as the passenger; an invite they sent as a driver stays, with the driver set null.)* *(As built, B43, Thu 24 Dec 2026: a route quote holds points of members other than the one who asked, so the completion also deletes the quotes that name a removed request or the member's pin, and every quote of a trip they drove or had a seat on. `route_cache` holds no member's pin (04 §3.3.5) and is left alone. Other quotes are not purged yet: the 1-day purge arrives with the trip-data retention job.)*

---

## 4. Enum types (schema `public`)

| Enum | Values | Tag |
|---|---|---|
| `member_badge` | `student`, `teacher`, `psg` (console statistics only, never shown to members: S0-19; stored for console totals only, S0-37, DQ-6 settled) | P1 |
| `badge_source` | `idp_role`, `email_domain`, `self_declared`, `admin` (`self_declared` is not written in v1: onboarding no longer asks, S0-19; the value is kept for a later decision) | P1 |
| `account_status` | `active`, `suspended`, `banned`, `deleting` | P1 |
| `staff_role` | `moderator`, `admin` | P1 |
| `attestation_kind` | `age_18_plus`, `driver_licence_insurance` | P1 |
| `consent_purpose` | `charter`, `privacy_notice`, `location_pin`, `live_location`, `notifications`, `wallet_terms` | P1 |
| `consent_action` | `grant`, `withdraw` | P1 |
| `legal_document_kind` | `charter`, `privacy_notice`, `live_location_notice`, `wallet_terms`, `licences` | P1 |
| `faculty_kind` | `faculty`, `school`, `institute`, `service` | P1 |
| `export_status` | `requested`, `building`, `ready`, `expired`, `failed` | Core |
| `setting_visibility` | `public` (anon too, through `get_public_config`), `member`, `staff` | P1 |
| `place_kind` | `landmark`, `highway_exit`, `meeting_point`, `campus_gate` | P1 |
| `holiday_kind` | `public`, `usj`, `closure` | Core |
| `trip_direction` | `to_campus`, `from_campus` | Core |
| `series_status` | `active`, `paused`, `ended` | Core |
| `series_exception_kind` | `skip`, `holiday_skip`, `holiday_override`, `conflict_skip` | Core |
| `trip_status` | `scheduled`, `boarding`, `in_progress`, `arrived`, `completed`, `cancelled`, `lapsed` | Core |
| `late_status` | `on_time`, `half`, `full`, `not_measured` | Core (S0-58) |
| `route_status` | `ready`, `estimated`, `stale` | Core (section 04) |
| `stop_kind` | `origin`, `pickup`, `dropoff`, `destination` | Core |
| `stop_status` | `pending`, `done`, `removed` | Core |
| `passenger_request_status` | `open`, `matched`, `cancelled`, `expired` | Core |
| `time_kind` | `arrive_by`, `depart_at` | Core |
| `ride_request_kind` | `request`, `invite` | Core |
| `request_scope` | `occurrence`, `weekly` | Core |
| `ride_request_status` | `pending`, `accepted`, `declined`, `withdrawn`, `expired`, `cancelled` | Core |
| `series_booking_status` | `active`, `paused`, `ended` | Core |
| `booking_status` | `awaiting_funds` (X6), `confirmed`, `boarded`, `completed`, `no_show`, `driver_no_show`, `disputed`, `cancelled_by_passenger`, `cancelled_by_driver`, `cancelled_by_system` | Core |
| `cancel_reason` | `member_choice` (a passenger cancel without a stated reason), the member-stated reasons of section 03 §4.2 `schedule_change`, `car_problem`, `illness`, `emergency`, `other` (added by the integration pass so `cancel_reason_code` can hold the driver's chip), `trip_edited`, `trip_cancelled`, `holiday`, `safety_block`, `moderation`, `security_cancel`, `account_deleted`, `attestation_revoked`, `interrupted`, `renewal_unfunded`, `seat_unavailable` | Core |
| `actor_kind` | `member`, `moderator`, `admin`, `system` | P1 |
| `message_kind` | `text`, `quick_reply`, `system` | Core |
| `outbox_status` | `pending`, `sending`, `sent`, `failed`, `dead`, `cancelled` | P1 |
| `push_provider` | `expo`, `fcm`, `apns` | P1 |
| `device_platform` | `android`, `ios` | P1 |
| `report_category` | `harassment`, `inappropriate_message`, `unsafe_driving`, `asked_for_cash_or_fare`, `fake_identity`, `discrimination`, `spam`, `low_rating_followup`, `payment`, `charter`, `other` | Core *(Tue 15 Dec 2026, B39 follow-ups, decided by Claude: `charter` added before `other`, so "Didn't respect the charter" (05 M62) can be filed as `charter`; the app's category list still sends `other` until a screen follow-up)* |
| `report_source` | `profile`, `chat`, `trip`, `rating` (X4), `urgence` (X5) | Core |
| `report_status` | `open`, `in_review`, `escalated`, `actioned`, `dismissed` | Core |
| `moderation_action_kind` | `warn`, `suspend`, `ban`, `lift`, `remove_content`, `security_cancel` | Core |
| `trip_role` | `driver`, `passenger` | Core |
| `reliability_kind` | `late_cancel`, `no_show`, `late_arrival` | Core |
| `reliability_status` | `pending` (in its contest window), `confirmed`, `disputed`, `voided` | Core |
| `dispute_subject` | `passenger_no_show`, `driver_no_show`, `conflicting_no_show`, `interrupted_trip`, `late_arrival`, `payment` (X6) | Core |
| `dispute_opener` | `passenger`, `driver`, `system` | Core |
| `dispute_status` | `open`, `decided`, `withdrawn` | Core |
| `dispute_decision` | `uphold`, `void`, `passenger_absent`, `driver_absent`, `both_void`, `release`, `refund`, `split` | Core (money values X6) |
| `rating_tag` | `punctual`, `safe_driving`, `friendly`, `clean_car` | X4 |
| `live_end_reason` | `driver_stop`, `trip_completed`, `trip_cancelled`, `campus_reached`, `last_dropoff`, `cap`, `app_closed`, `roster_changed`, `switched_off` (`switched_off`: the privacy kill switch `features.live_location` was turned off, 06 §9.10, added Thu 8 Oct 2026, S0-58; `driver_stop` and `app_closed` are not written in v1: there is no Stop button since S0-58, and a closed app or lost signal leaves the session active; the values are kept for the fallback where sharing becomes optional again, section 03 §3.16) | Core (S0-58) |
| `arrival_source` | `driver_tap`, `geofence`, `passenger_tap`, `cron` | Core |
| `arrival_flag` | `too_early`, `far`, `mocked`, `teleport`, `offline_late` | Core (S0-58) |
| `commute_counterfactual` | `drive_alone`, `dropped_off`, `bus_taxi_service`, `walk_other`, `not_answered` | X3 (section 04) |
| `traffic_purpose` | `publish`, `insertion`, `t_minus_15` (the periodic `live` purpose was removed by the critic pass, section 04 D4-7) | X2 (section 04) |
| `vehicle_powertrain` | `ice`, `hev`, `phev`, `bev` | X1 |
| `vehicle_category` | `small_city`, `compact`, `family_sedan`, `compact_suv`, `pickup`, `large_suv`, `hybrid`, `electric` | X1 |
| `consumption_source` | `epa`, `ademe`, `category` | X1 |
| `vehicle_review_status` | `not_required`, `pending`, `approved`, `downgraded`, `rejected` | X3 |
| `fuel_grade` | `ron95`, `ron98`, `diesel` | X1 |
| `price_status` | `pending`, `approved`, `rejected`, `superseded` | X3 |
| `price_source` | `ipt`, `ministry`, `news`, `admin` | X3 |
| `price_mode` | `auto`, `lowered`, `free` | X3 |
| `electricity_tier` | `urban_below_700m`, `rural_above_700m` | X3 (section 04) |
| `payment_mode` | `none`, `wallet` | Core (`none` until X6) |
| `wallet_account_kind` | `user_available`, `user_held`, `user_withdraw_pending`, `user_receivable`, `ext_topup_clearing`, `ext_withdraw_clearing`, `platform_suspense`, `platform_writeoff` | X6 |
| `wallet_journal_kind` | `topup_credit`, `hold`, `hold_return`, `release`, `late_cancel_split`, `no_show_capture`, `late_arrival_refund`, `withdrawal_request`, `withdrawal_complete`, `withdrawal_fail`, `admin_adjust`, `reversal` | X6 |
| `hold_status` | `held`, `scheduled`, `disputed`, `release_blocked`, `settled` | X6 |
| `hold_outcome` | `released`, `split`, `returned` | X6 |
| `hold_rule` | `arrival`, `no_show`, `driver_no_show`, `late_cancel`, `admin` | X6 |
| `wallet_provider` | `mock` (later `suyool`, `whish`) | X6 |
| `topup_channel` | `mock_card`, `mock_wallet`, `mock_cash` | X6 |
| `topup_status` | `pending`, `completed`, `failed`, `expired`, `cancelled` | X6 |
| `withdrawal_method` | `whish`, `omt`, `bank_account` | X6 |
| `withdrawal_status` | `requested`, `completed`, `failed`, `cancelled` | X6 |

- Adding a value is `alter type … add value` in its own migration (a new value cannot be used in the transaction that adds it) [I]; values are never removed or renamed in v1. The X-tagged values are added by that extra's migration.
- **Open catalogues are text, not enums:** `notifications.type` and `audit_log.action` use `<domain>.<event>` codes (`request.created`, `moderation.warned`, `booking.accept`) with CHECK `~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'` (digits allowed: `reminder.t60`). Section 03 (member events), section 06 (staff events, audit codes) and section 08 (security events) own the catalogues; `private.emit()` and `private.audit()` refuse a code missing from their registry constant, so a new event needs no migration.

---

## 5. Helper functions: the privacy rules in SQL (schema `private`)

### 5.1 Two families
| Family | Signature | Who may execute | Used by |
|---|---|---|---|
| **Internal helpers** (section 03 §1.2 and section 08 names) | take the user id: `private.is_active_member(uid)`, `private.assert_active_member(uid)`, `private.has_role(uid, role)`, `private.can_drive(uid)`, `private.block_set(uid)`, `private.is_blocked_between(a, b)`, `private.is_trip_participant(uid, trip)`, `private.in_ride_context(viewer, subject)`, `private.is_verified(uid)` and `private.mark_verified(uid, at)` (§5.5, identity rules; S0-38) | the owner only (`revoke execute … from public, anon, authenticated`) | SECURITY DEFINER RPCs and jobs, which run as the owner |
| **RLS helpers** `private.rls_*` | **no viewer parameter**: the viewer is always `(select auth.uid())` inside | `authenticated` (a policy runs as the querying role, so that role must be able to execute what the policy calls [I]) | RLS and Realtime policies |

All are `language sql stable security definer set search_path = ''` (except `private.mark_verified`, which writes and is `volatile`, §5.5), owned by `postgres`, in the unexposed `private` schema, so none is callable over `/rpc` [V, research 04 §5.2 pattern]. An RLS helper can only answer a question about its caller, so even a direct call leaks nothing about a third party. Each is a one-line wrapper over the internal helper; pgTAP tests the internal helper's truth table once and each wrapper's binding to `auth.uid()` once.

### 5.2 Standing, roles, driving
```sql
-- internal: may the member act socially? (section 03 assert_active_member raises the same answer as an error)
create function private.is_active_member(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profile_private pp
    where pp.user_id = p_uid
      and pp.onboarded_at is not null            -- 18+ attestation + current charter + privacy notice accepted (no faculty, no badge: S0-19, S0-20)
      and (pp.account_status = 'active'
           or (pp.account_status = 'suspended' and pp.suspended_until <= now())));
$$;
create function private.rls_active_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_member((select auth.uid())); $$;

-- internal (section 03 name): live role lookup; admin implies moderator; only while active
create function private.has_role(p_uid uuid, p_role public.staff_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_member(p_uid)
     and exists (select 1 from public.user_roles ur
                 where ur.user_id = p_uid and (ur.role = p_role or ur.role = 'admin'));
$$;

create function private.can_drive(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attestations a
                 where a.user_id = p_uid and a.kind = 'driver_licence_insurance'
                   and a.withdrawn_at is null and (a.valid_until is null or a.valid_until > now()));
$$;

-- *As built Wed 23 Dec 2026 (B43 part 5a):* `private.is_active_member` is also false for a member with `profile_private.deletion_requested_at` set, unless `private.running_trips(uid)` lists a trip they keep (in progress, or boarding with someone on board); `private.has_role` is false for a scheduled member whatever the trip; `private.assert_active_member` refuses them with reason `deletion_scheduled` on the same terms. A trigger on trips, trip_series, bookings, ride_requests and passenger_requests refuses any new row for such a member.
```
- Roles are read **live** from `user_roles` (instant revocation, ASVS 8.3.2), never from the JWT claims or `user_metadata` (advisor lint 0015 [V]); the `app_priv` claim of section 08 §5.5 is for the UI only.
- `onboarded_at` is cleared for everyone in one `UPDATE` when a charter or privacy-notice version with `requires_reacceptance` is published, and set again when the member accepts, so the RLS check stays one indexed lookup [I].
- *As built Thu 24 Dec 2026 (B43):* the exception is the demo's own migrations (`privacy@v2`, `privacy@v3`, `privacy@v4`), which put the stamps back (08 §20.8).

### 5.3 Blocks, trip links and the ride context
```sql
create function private.block_set(p_uid uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(x), '{}') from (
    select b.blocked_id as x from public.blocks b where b.blocker_id = p_uid
    union
    select b.blocker_id      from public.blocks b where b.blocked_id = p_uid) s;
$$;
-- private.rls_block_set() = block_set(auth.uid()); policies use  not (x = any ((select private.rls_block_set())::uuid[]))
-- (the cast is needed: `any ((select …))` reads as a subquery and fails with uuid = uuid[]; an empty array gives
-- true even for a null x, so a branch on a nullable x adds `x is not null`; B11a round 2)

-- "live" booking = not cancelled, or cancelled less than 24 h ago (section 03 §1.2, section 08 §6.4)
create function private.booking_is_live(p_status public.booking_status, p_cancelled_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_status not in ('cancelled_by_passenger','cancelled_by_driver','cancelled_by_system')
      or p_cancelled_at > now() - interval '24 hours'; $$;

create function private.rls_trip_passenger(p_trip uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings b
                 where b.trip_id = p_trip and b.passenger_id = (select auth.uid())
                   and b.status in ('awaiting_funds','confirmed','boarded','completed','no_show','driver_no_show','disputed'));
$$;
-- private.rls_trip_driver(p_trip)      = exists trips t where t.id = p_trip and t.driver_id = auth.uid()
-- private.rls_trip_participant(p_trip) = rls_trip_driver(p_trip) or rls_trip_passenger(p_trip)
--   (stricter than section 03's RPC helper: a cancelled passenger stops seeing the car's stops at once)
--   *Amended Fri 18 Dec 2026 (B33 part 1b; decisions log):* as built, the passenger branch also needs an active caller and no block between the caller and the driver (DM-7, DM-8), the gate get_trip applies to a passenger; the driver stays a participant in any account state. `trip_stops_select` shows a passenger no removed stop, and no stop at all while any rider is hidden from them by `private.person` (`private.rls_trip_stops_shown`): the legs around a hidden pickup would place it, as get_trip drops the route for the same reason.
--   *As built Thu 24 Dec 2026 (B47; decisions log):* the driver branch of `trip_stops_select` and of `get_trip` also applies DM-7 once a seat is no longer driven to (§6.4.3).
-- private.rls_trip_requester(p_trip)   = exists ride_requests r where r.trip_id = p_trip
--   and r.passenger_id = auth.uid() and r.status = 'pending'   (requests and invites; once accepted, the booking governs)
--   Amended Sat 28 Nov 2026 (B31 part 1a, review round 1; decisions log): and r.driver_id not in rls_block_set() (DM-7) and the caller
--   is_active_member (DM-8), as private.rls_trip_requester is built
--   As built Sun 27 Dec 2026 (issue #220): and r.expires_at > now(), here and in branch (1) of in_ride_context
-- private.rls_trip_linked(p_trip)      = rls_trip_participant(p_trip) or rls_trip_requester(p_trip)
--   or a booking of mine on p_trip cancelled less than 24 h ago (booking_is_live): the trip row only
--   *Amended Fri 18 Dec 2026 (B33 part 1c; decisions log):* as built, the 24 h branch is a booking of the caller on p_trip in a cancelled status (`cancelled_by_passenger`, `cancelled_by_driver`, `cancelled_by_system`) whose `cancelled_at` is under 24 h old, and it needs an active caller and no block between the caller and the driver (DM-7, DM-8). It opens the `trips` row only: `trip_stops`, `get_trip`, the `trip:` topic and `route_line` stay closed to that passenger.
-- private.rls_series_member(p_series)  = the series' driver, or a passenger with an active or paused series_booking on it

-- *Amended Tue 15 Dec 2026 (the student, B39 part 2): a report is a safety act, so a block, either way, never stops one. `create_report` therefore does not call this function: it uses `private.report_context` (this rule without its block line, and with a request in any state or a conversation as the history, so the answer is the same whether a block cancelled the request or not) and `private.report_conversation_member`, and `private.trip_reportable` keeps the block term only for a trip seen in search.* *Decided by the student, Thu 17 Dec 2026 (B39 follow-ups; decisions log): a SUSPENDED member may report (`private.can_report`: onboarded, active or suspended); a banned member, one being deleted and one before first run stay refused. The report checks above use `can_report` for the reporter instead of `is_active_member`; the search branch of `trip_reportable` still needs an active viewer, since a suspended member is in no search (08 §13.2).*
create function private.in_ride_context(p_viewer uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_subject = p_viewer then true
    when not private.is_active_member(p_viewer) then false
    when private.is_blocked_between(p_viewer, p_subject) then false
    when exists (select 1 from public.profile_private t
                 where t.user_id = p_subject and t.account_status in ('banned','deleting')) then false
    else
      -- (1) a pending request or invite links the driver and the passenger
      --     (an accepted one is covered by its booking in (3), with the 24 h cancel rule)
      exists (select 1 from public.ride_requests r
              where r.status = 'pending'
                and ((r.driver_id = p_viewer and r.passenger_id = p_subject)
                  or (r.passenger_id = p_viewer and r.driver_id = p_subject)))
      -- (3) the same trip: driver and passenger, or two passengers, with live bookings
      or exists (select 1 from public.bookings a join public.trips t on t.id = a.trip_id
                 where private.booking_is_live(a.status, a.cancelled_at)
                   and ((a.passenger_id = p_viewer
                         and (t.driver_id = p_subject
                              or exists (select 1 from public.bookings b
                                         where b.trip_id = a.trip_id and b.passenger_id = p_subject
                                           and private.booking_is_live(b.status, b.cancelled_at))))
                     or (t.driver_id = p_viewer and a.passenger_id = p_subject)))
      -- (2) a conversation between them that is not purged yet
      or exists (select 1 from public.conversations c
                 where (c.driver_id = p_viewer and c.passenger_id = p_subject)
                    or (c.passenger_id = p_viewer and c.driver_id = p_subject))
  end;
$$;
-- private.rls_in_ride_context(p_subject) = in_ride_context(auth.uid(), p_subject)
--   *Amended Fri 18 Dec 2026 (B33, the bookings branch; decisions log):* branch (3) is built as written above, with 02's `booking_is_live` written out in the function (not cancelled, or `cancelled_at` under 24 h old, so a status such as `completed`, `no_show` or `disputed` stays live), and the driver is `trips.driver_id`. Branches (1) and (2) and the guards keep their form of the B35 purge fix (a conversation counts only while `purge_after` is ahead; a suspended subject, as well as a banned or deleting one, is out). Two consequences are the design's own and are named here: a seat that has been completed links the driver and the co-passengers for good (no end date on the booking, only the block and the account rules), and a passenger whose own seat was cancelled under 24 h ago still reaches the driver and the other live co-passengers, as 08 §6.4 line 3 says.
```
- This is the whole "no directory" rule (DM-5), exactly section 08 §6.4. It backs the `profiles` and `vehicles` policies, `get_person_card`, `get_trip_vehicle` and `get-media-url` (§7.1, §7.3). Search and pin results do not call it: those RPCs return the listed card fields for the rows they return (section 08 V-2, V-3).
- Indexes that keep it cheap: `ride_requests(driver_id, passenger_id) where status = 'pending'` and its mirror, `bookings(trip_id, passenger_id)`, `bookings(passenger_id, trip_id)`, `conversations(driver_id, passenger_id)` and its mirror, `blocks` primary key and `(blocked_id, blocker_id)`.

### 5.4 Other RLS helpers
| Helper | True when (viewer = `auth.uid()`) |
|---|---|
| `private.rls_conversation_member(p_conv uuid)` | the viewer is the conversation's `driver_id` or `passenger_id` and the other member is not in the viewer's block set |
| `private.rls_can_watch_live(p_session uuid)` | the session is active (`ended_at is null and now() < expires_at`) and the viewer holds a `confirmed` or `boarded` booking on its trip (Core, S0-58) |
| `private.rls_can_read_live(p_session uuid)` | the `live_sessions` read rule: the viewer is the session's `driver_id`, or `rls_can_watch_live` is true and no block separates the viewer and the driver, in either direction (student decision 17 Dec 2026; B38a follow-up L1) |
| `private.rls_can_send_live(p_session uuid)` | the session is active and the viewer is its `driver_id` (Core, S0-58) |
| `private.topic_uuid(t text)` | not a viewer helper: the uuid after `<prefix>:` in a Realtime topic, or `null` if malformed (immutable, never raises) |

### 5.5 The earned "Verified" mark (identity rules, Fri 2 Oct 2026; S0-35, a milestone since S0-38; section 03 DL-19)
A member shows **✓ Verified** once they have completed **one ride** (a booking of theirs reached `completed`) or **one drive in which at least one passenger rode** (a trip they drove reached `completed` with at least one `completed` booking), and **keeps it for good**: a milestone, like Instagram's check, not a score (S0-38, which clarified S0-35). Section 03 DL-19 owns the rule and its edge cases; this is its SQL. The mark is **stored once**: `profiles.verified_at` (§6.1.1) is set by the first qualifying completion, inside the transition that completes the booking or the trip, and is **never cleared**, so no-shows, late cancellations, late arrivals, reports, blocks, ratings, sanctions and the 12-month pseudonymisation of the trip that earned it all leave it in place (03 T-VER-5..7).

```sql
-- internal (owner only): record the milestone once, at the instant of the completion that earns it.
-- Called only inside section 03's transitions: BK-6 and BK-14 into 'completed' (the booking's passenger)
-- and TR-8 with >= 1 completed booking (the trip's driver). A second call changes nothing.
create function private.mark_verified(p_uid uuid, p_at timestamptz) returns void
language sql volatile security definer set search_path = '' as $$
  update public.profiles set verified_at = p_at
   where id = p_uid and verified_at is null; $$;

-- internal (owner only): the boolean that every member-facing read returns as `verified` (§7.1)
create function private.is_verified(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.verified_at is not null from public.profiles p where p.id = p_uid), false); $$;
```
- **Family and grants:** both are internal helpers (§5.1): `revoke execute … from public, anon, authenticated`. There is **no `private.rls_*` wrapper**: no policy needs the mark, and a callable helper would answer for any uuid, which is a member directory by another name. A member read returns `private.is_verified(person)` (or the same expression, `verified_at is not null`, on the `profiles` row it already joins) inside its own SECURITY DEFINER body, only for the people it already returns. `profiles.verified_at` itself is granted to no API role (§6.1.1).
- **Who writes it** (section 03 DL-19 has the call sites): the functions that perform BK-6 (`report_arrival`, `confirm_arrival`, `job_auto_close`) and BK-14 into `completed` (`admin_resolve_dispute`) call `private.mark_verified(passenger_id, <the transition's instant>)` in the same transaction; `job_complete_trips` (TR-8) calls `private.mark_verified(driver_id, completed_at)` when at least one booking of the trip is `completed`. A trip whose every passenger was a no-show earns its driver nothing (index OQ-ST-23, settled by S0-38), nor does a lapsed, cancelled or interrupted trip. Nothing else writes the column: no RPC, `admin_*` RPC or job sets or clears it, so it is earned, never given or taken away; the seed and the pgTAP fixtures call the same helper (§12.1, §14.3).
- **What leaves the database:** members get `verified` only, true or false, for other members and for themselves (`get_my_profile`); there is no "lost" state, so `false` only ever means "no completed trip yet". The date (`verified_at`) goes only to staff, as the date the mark was earned, through an audited `admin_*` read (section 06's `admin_get_user`).
- **Indexes:** none new. Reads go by the `profiles` primary key; `mark_verified` is one primary-key update that matches nothing once the mark is earned, so later completions pay one probe and take no row lock.
- **Locks:** a first-time update takes the member's `profiles` row lock, the last level of section 03 §1.8 (ascending id when one transaction marks several members), after the trip and booking locks of the same transaction.
- **Retention:** `verified_at` lives as long as the account (§11): it is no input of any retention job, so pseudonymising the booking or trip that earned it at 12 months, or purging old marks and sanctions, never changes it; account deletion deletes it with the `profiles` row, and a later sign-in starts a new account without it (section 03 §3.18).
- **Build order:** the column and `private.is_verified` ship in build step B26 with section 05's `get_person_card` and `get_my_profile`, the first reads that return the field, so `search_trips` (B30) already finds it; no stub is needed, since the reader is complete and returns false for everyone until a completion writes the column. `private.mark_verified` ships with the first completion transitions in build step B38 (BK-6, TR-8), and `admin_resolve_dispute` calls it for BK-14 when it ships in B42 (§13.3 Core-DB-5).
- **Withdrawn Fri 2 Oct 2026 (S0-38):** S0-35's read-time derivation, `private.verified_state(uuid)`, which re-derived the mark on every read from `bookings`, `trips`, `reliability_events` and `moderation_actions` (no column at all) and let a confirmed no-show or a warn, suspend or ban remove it, is retired before any code, with its "lost mark" case and its 12-month lapse.

---

## 6. Tables

Each table follows one template: purpose · columns · keys and indexes · RLS (in words, then a SQL sketch) · grants · retention · data-inventory tag (purpose · sensitivity · who sees it · legal basis). Sensitivity: **R** reference, no personal data · **M** member-visible personal data (ride context) · **P** restricted personal data · **L** location-derived personal data · **S** safety and moderation · **F** financial · **X** security or technical. Legal basis (Law 81/2018): **membership** = the service the member signed up for, USJ members for its lawful activities (Art. 94(5)), plus the charter consent; **consent** = explicit prior agreement, recorded (Art. 94(7)); **legal** = an obligation (money records at the partner, proof of consent) [I, research 05 §4.1, 04 §5.4]. Section 08 §20.4 is the dossier view of the same inventory.

"FK → x (cascade | set null | restrict)" gives the `on delete` behaviour. "No DML" means no `INSERT`/`UPDATE`/`DELETE` for `anon` or `authenticated`; the named functions (section 03 names unless stated) are the only writers.

### 6.1 Identity and membership

#### 6.1.1 `profiles` (public, P1)
**Purpose:** the member card. Only fields another member may see in a ride context live here, plus two columns never granted to members: `badge`, console-only, stored for console totals only (S0-19, S0-37), and `verified_at`, the instant the earned "Verified" mark was earned, which members receive only as the boolean `verified` (§5.5; S0-35, stored as a milestone since S0-38).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | — | PK; FK → `auth.users(id)` (cascade) |
| `first_name` | text | no | — | `is_clean_text(first_name, 60)`; from the IdP `given_name`, not editable by the member. Fallback when the claim is missing (Entra emits `given_name`/`family_name` only as optional claims [I, checked in S-AUTH-1]; 01 §8.3–§8.4 add them to the app registration): the first word of `name` |
| `last_name` | text | no | — | `is_clean_text(last_name, 60)`; from the IdP `family_name`, else the rest of `name`, else `'.'`; the hook never fails a sign-in on a missing name |
| `faculty_code` | text | yes | null | FK → `faculties(code)` (restrict); **optional**, set or cleared by the member on their own profile (`update_my_profile`); never asked at sign-up or onboarding; shown only on the person card and the member's own profile, never on cards (S0-20) |
| `home_campus_id` | uuid | yes | null | FK → `campuses(id)` (set null); **optional**, the member's own campus, picked from a dropdown in Edit profile (S0-124, Fri 16 Oct 2026) and set or cleared by `update_my_profile`; returned only by `get_my_profile()` (not granted to other members) |
- **Amended (S0-124b, Fri 16 Oct 2026):** `faculty_code` and `home_campus_id` are **required to finish first run** (prefilled from the IdP when it provides them, else picked), still nullable in the table; the member's **home point** is a new owner-only private row (not in `profiles`), used only to pre-fill points.
- **As built Thu 24 Dec 2026 (B26):** `private.home_points` (`user_id` primary key → `profiles`, cascade; `location` geography point; `updated_at`), RLS on, no grants; `get_my_home_point()` and `set_my_home_point(lat, lng)` for its owner; deleted when account deletion is asked; in the member's export.
| `badge` | member_badge | yes | null | **Console statistics only, never shown to members and not granted to `authenticated`** (S0-19; stored for console totals only, aggregated by `admin_stats()`, never per member: S0-37, which settled DQ-6 on Fri 2 Oct 2026). IdP role, else e-mail domain (`profile_private.badge_source`), else null; an admin may correct it. **Null until known** (critic pass): an `@usj.edu.lb` member without an IdP role has no badge when the Custom Access Token hook creates the row. Onboarding no longer asks for it and `onboarded_at` no longer waits for it, so it may stay null for good |
| `verified_at` | timestamptz | yes | null | **Core** (identity rules, S0-38; added in build step B26, §13.3). The **Verified milestone**: the instant of the member's first completed ride or first completed drive with at least one completed booking (§5.5, section 03 DL-19); set once by `private.mark_verified` inside section 03's BK-6, BK-14 and TR-8, **never cleared**; **not granted to `authenticated`**: members get only the boolean `verified` through the reads of §7.1, staff the date through section 06's `admin_get_user` |
| `avatar_path` | text | yes | null | **X1**; object name in the private bucket `avatars`, CHECK `split_part(avatar_path, '/', 1) = id::text` |
| `is_demo` | boolean | no | false | seed marker; the app shows a "Demo" chip |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** PK only (reads are by id).
- **RLS:** SELECT my own row, or a row in my ride context. No DML (the sign-in hook creates the row and sets the badge, section 08 §5.5 C3; `update_my_profile` sets or clears the optional faculty; `media-upload` sets the photo, X1; section 03's completion transitions set `verified_at` once through `private.mark_verified`, §5.5).
```sql
alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid()) or private.rls_in_ride_context(id));
```
- **Grants:** `grant select (id, first_name, last_name, faculty_code, avatar_path, is_demo) on public.profiles to authenticated;` (campus update, 2 Oct 2026: `badge` removed from the list; admins read it only as counts through `admin_stats()`). `verified_at` is not in the list either (S0-38): members read the mark only as the boolean `verified`.
- **Retention:** account lifetime. **Inventory:** identification and trust inside rides · **M** · self; ride context · membership. `badge`: console statistics · **P** · admins, as counts only · membership (S0-37; DQ-6 settled). `verified_at`: the Verified milestone · **P** · admins (the date; self and ride context get only the boolean) · membership; account lifetime, so it survives the 12-month pseudonymisation of the trips it came from (S0-38, §11).

#### 6.1.2 `profile_private` (public, P1)
**Purpose:** the member's own account state and preferences, readable by the member only (section 08 §6.3). Identity keys live in `identity_links`.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `user_id` | uuid | no | — | PK; FK → `profiles(id)` (cascade) |
| `account_status` | account_status | no | `'active'` | written only by the moderation and deletion functions |
| `suspended_until` | timestamptz | yes | null | CHECK `(account_status = 'suspended') = (suspended_until is not null)` |
| `status_changed_at` | timestamptz | no | now() | |
| `badge_source` | badge_source | yes | null | set together with `profiles.badge`; not granted to `authenticated` (S0-19) |
| `onboarded_at` | timestamptz | yes | null | 18+ attestation + current charter + current privacy notice (section 08 §5.10). Campus update, 2 Oct 2026: faculty and badge are no longer required (S0-19, S0-20) |
| `locale` | text | no | `'en'` | `in ('en','fr','ar')`; the v1 app offers `en` only (keys kept for French and Arabic) |
| `accept_invites` | boolean | no | true | drivers may invite me from my pins (section 08 §9.1) |
| `commute_counterfactual` | commute_counterfactual | no | `'not_answered'` | **X3** Impact USJ: "Without CoUSJ, how would you usually make this trip?" (section 04 §8.1; research 04 §4.2) |
| `rating_avg` | numeric(3,2) | yes | null | **X4**; revealed ratings only, maintained by the reveal job; others never read it: they see `public_rating_avg` |
| `rating_count` | integer | no | 0 | **X4** |
| `public_rating_avg` | numeric(3,2) | yes | null | **X4**, B76: the average other members see; moves only when 3 or more further revealed ratings exist (03 §3.14) |
| `public_rating_count` | integer | no | 0 | **X4**, B76: how many revealed ratings that average covers |
| `public_rating_tags` | jsonb | no | `{}` | **X4**, B77: the tag counts of those ratings, moved with the average |
| `deletion_requested_at` | timestamptz | yes | null | |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** PK; `(account_status) where account_status <> 'active'`.
- **RLS:** SELECT own row. No DML (`get_my_account_state`, `update_my_preferences`, moderation and deletion functions).
```sql
create policy profile_private_select on public.profile_private for select to authenticated using (
  user_id = (select auth.uid()));
```
- **Grants:** `select` on every column except `badge_source` (S0-19).
- **Retention:** account lifetime. **Inventory:** account state, preferences · **P** · self; staff through audited RPCs · membership.

#### 6.1.3 `private.identity_links` (private, P1, new; section 08)
**Purpose:** the IdP link. Identity is keyed on `tid` + `oid` ("never use `email` or `upn` for authorization", research 03 §4.3 [V]).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `user_id` | uuid | no | — | PK; FK → `profiles(id)` (cascade) |
| `provider` | text | no | — | `in ('azure','keycloak')`; Keycloak is dev/demo only (the production config test rejects it) |
| `issuer` | text | no | — | the ID token `iss` |
| `tid` | uuid | no | — | tenant id |
| `oid` | uuid | no | — | object id |
| `email` | text | no | — | `email ~ '^[^@\s]+@[^@\s]+$'`; never returned to another member |
| `email_domain` | text | no | generated | `generated always as (lower(split_part(email, '@', 2))) stored` |
| `first_seen_at`, `last_sso_at` | timestamptz | no | now() | |

- **Keys/indexes:** PK; `unique (tid, oid)`.
- **Written by:** the Custom Access Token hook on the first token (section 08 §5.5 C3), from provider-written `identity_data`, never from `raw_user_meta_data` (user-editable [V, research 03 §4.4]); later tokens must match (C3). Spike S-AUTH-1 (section 08) confirms where `custom_claims` land for Azure and Keycloak [U].
- **RLS:** enabled, no policy. **Grants:** none.
- **Retention:** account lifetime. **Inventory:** sign-in and the membership gate · **P** · system only · membership.
- *Amended Sat 28 Nov 2026 (B26, S0-124):* who sees `email` is the system, and the member itself through `get_my_profile()` only (M44's read-only "From your USJ account" line); never another member. The other columns stay system only.

#### 6.1.4 `private.session_sso` (private, P1, new; section 08)
**Purpose:** the time of the real SSO behind each session, for step-up checks (withdrawals, deletion, role changes; section 08 §5.9).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `session_id` | uuid | no | — | PK; `= auth.sessions.id` |
| `user_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `sso_at` | timestamptz | no | — | |

- **Indexes:** `(user_id)`. **RLS:** enabled, no policy. **Grants:** none. **Retention:** the row is removed when its session ends (the cleanup joins `auth.sessions`). **Inventory:** step-up · **X** · system only · membership.

#### 6.1.5 `attestations` (public, P1)
**Purpose:** the member's own declarations: 18+ (everyone) and "I hold a valid licence and insurance" (drivers). No document is stored (APP-CONCEPT §1).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `user_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `kind` | attestation_kind | no | — | |
| `text_version` | text | no | — | the exact wording shown, e.g. `driver_licence_insurance@v1` (section 08 §20.8) |
| `attested_at` | timestamptz | no | now() | |
| `valid_until` | timestamptz | yes | null | null for `age_18_plus`; `attested_at + 12 months` for the driver attestation (re-confirmed yearly) [I] |
| `withdrawn_at` | timestamptz | yes | null | |

- **Keys/indexes:** `unique (user_id, kind) where withdrawn_at is null`.
- **RLS:** SELECT own rows. No DML (`confirm_age_18`, `attest_driver`, `withdraw_driver_attestation`; withdrawing the driver attestation cancels future driven trips, section 03 TR-5 `attestation_revoked`). *S0-81 (Sun 11 Oct 2026): the app has no Withdraw, so `withdraw_driver_attestation` is not built and `attestation_revoked` goes unused (00 S0-81).*
- **Grants:** `select` on all columns.
- **Retention:** account lifetime. **Inventory:** eligibility · **P** · self · membership.

#### 6.1.6 `user_roles` (public, P1)
**Purpose:** the only extra powers, `moderator` and `admin` (admin implies moderator); the brief's role-based access is met through them (S0-19). Badges (student, teacher, PSG) are not roles and are never shown to members.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `user_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `role` | staff_role | no | — | |
| `granted_by` | uuid | yes | null | FK → `profiles(id)` (set null); null = bootstrap |
| `granted_at` | timestamptz | no | now() | |
| `reason` | text | no | — | `is_clean_text(reason, 500)` |

- **Keys/indexes:** PK `(user_id, role)`.
- **RLS:** SELECT own rows (the app shows "Moderator" in the menu). No DML (the admin role RPCs of sections 06 and 08, step-up, reason, audited; the last admin cannot be removed; the first admin comes from the deploy script, `infra/scripts/bootstrap-admin.sh`).
- **Grants:** `select (user_id, role, granted_at)`.
- **Retention:** while granted; the history is in `audit_log`. **Inventory:** access control · **X** · self · membership (staff duty).

#### 6.1.7 `consents` (public, P1, append-only)
**Purpose:** proof of every consent given and withdrawn, with the text version (Law 81 Art. 94(7); brief: geolocation only with explicit consent).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `user_id` | uuid | no | — | **no FK** (append-only) |
| `purpose` | consent_purpose | no | — | |
| `action` | consent_action | no | — | |
| `text_version` | text | no | — | `<key>@v<n>` (section 08 §20.8); for `charter` and `privacy_notice` a published `legal_documents.version` |
| `source` | text | no | `'app'` | `in ('app','console','system')` |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `(user_id, purpose, created_at desc)`; the current state is the latest row per purpose (`private.has_consent(uid, purpose, min_version)`; *Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): built as `has_consent(uid, purpose, p_version)`, the exact version; a null version is never consented*).
- **RLS:** SELECT own rows. No DML (`record_consent`, `accept_legal_document`).
- **Grants:** `select` on all columns.
- **Retention:** account lifetime + 12 months: at deletion a `withdraw` row is written for each purpose still granted; the weekly job deletes the rows of deleted members 12 months later.
- **Inventory:** proof of consent · **P** · self; admins through an audited RPC · legal (proof).

#### 6.1.8 `legal_documents` (public, P1, new)
**Purpose:** the versioned texts: charter, privacy notice, live-location notice (Core since S0-58: `live_location@v2`, "required to offer rides"), wallet terms (X6), open-source licences.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `kind` | legal_document_kind | no | — | |
| `version` | text | no | — | `version ~ '^[a-z0-9_]+@v[0-9]+$'`, e.g. `privacy@v1` |
| `title` | text | no | — | `is_clean_text(title, 120)` |
| `body_md` | text | no | — | `char_length(body_md) <= 100000`; shown as sanitised text |
| `requires_reacceptance` | boolean | no | false | publishing it clears `onboarded_at` for charter / privacy notice (§5.2) |
| `published_at` | timestamptz | yes | null | null = draft |
| `created_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (kind, version)`; `(kind, published_at desc) where published_at is not null`.
- **RLS:** SELECT published rows. The public privacy-notice web page is a static build of the same text (section 01), so nothing here is anon-readable. No DML (`admin_publish_legal_document`).
- **Grants:** `select` on all columns. **Retention:** indefinite (proof of what was accepted). **Inventory:** reference · **R**.

#### 6.1.9 `faculties` (public, P1, new)
**Purpose:** the controlled list behind the optional `profiles.faculty_code` (faculties, schools, institutes, PSG services), picked by the member on their own profile (S0-20).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `code` | text | no | — | PK; `code ~ '^[A-Z0-9_]{2,16}$'` |
| `name` | text | no | — | English name (i18n key `faculty.<code>`) |
| `kind` | faculty_kind | no | — | |
| `campus_id` | uuid | yes | null | FK → `campuses(id)` (set null); informative |
| `active` | boolean | no | true | |
| `sort` | smallint | no | 0 | |

- **RLS:** SELECT all rows (needed by the profile's faculty picker). No DML (`admin_upsert_faculty`). **Grants:** `select` on all columns. **Retention / inventory:** reference · **R**.

#### 6.1.10 `data_exports` (public, Core, new)
**Purpose:** "export my data" (privacy centre), at most one per 24 h; the zip sits in the private `exports` bucket at `{user_id}/{export_id}.zip` and is handed out as a 15-minute signed URL (section 01 §11).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `user_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `status` | export_status | no | `'requested'` | |
| `object_path` | text | yes | null | CHECK `object_path is null or split_part(object_path, '/', 1) = user_id::text` |
| `requested_at` | timestamptz | no | now() | |
| `ready_at`, `expires_at` | timestamptz | yes | null | `expires_at = ready_at + 24 h` |
| `next_allowed_at` | timestamptz | no | — | `requested_at + 24 h` (`limits.exports_per_day` = 1) |
| `error_code` | text | yes | null | |

- **Keys/indexes:** `(user_id, requested_at desc)`; `(expires_at) where status = 'ready'`.
- **RLS:** SELECT own rows (suspended and banned members included). No DML (`request_data_export`; `svc.export_mark_ready` from `export-my-data`).
- **Grants:** `select` on all columns.
- **Retention:** the object is deleted at `expires_at` (status `expired`); the row 30 days later; a `failed` row 30 days after `requested_at`. **Inventory:** the access right (Law 81 Art. 99) · **P** · self · legal.

*As built Tue 22 Dec 2026 (B43 part 1; decisions log):* an export that failed, or was left unfinished 15 minutes after its request, does not count against the day; a CHECK ties `ready` and `expired` to a path and both times; `error_code` is a code (`^[a-z][a-z_]{0,39}$`). The file name is fixed by `svc.export_mark_ready` to `{user_id}/{export_id}.zip`. The bucket `exports` is private, 20 MB, zip only, with no policy on `storage.objects`. The deletion of the object at `expires_at` and of the row 30 days later is the retention job's. *(As built Tue 22 Dec 2026, B43 part 7: the nightly job marks a ready export `expired` at `expires_at` and deletes the row of an expired export 30 days after `expires_at`; the file is removed by the Edge Function `export-sweep`, which its own hourly job wakes, through the Storage API, since `storage.protect_delete` refuses a DELETE on `storage.objects`; it removes every file of the bucket that belongs to no ready export and is at least an hour old. The job `export-sweep` wakes the function every hour (`20 * * * *`; an addition to 03 §6's nightly job, which is in its table too), so a file is removed within about an hour after its `expires_at`; the member can no longer sign it from `expires_at`. A `failed` export has no `expires_at`: its row goes 30 days after `requested_at` (the student, 23 Dec 2026), at the same nightly run. A `requested` or `building` row has no period in this design; an abandoned build turns `failed` only when `export_mark_failed` runs or the member asks again, so it is kept until then.)* *(Thu 24 Dec 2026: `job_retention_moderation` joins them (reports closed, and sanctions ended, 12 Beirut calendar months ago; a report waits for its trip's open contest and its held chat, a sanction for an open report that names it), and `job_retention_consents` (the consents of deleted members, its own step, dated by the `account.deleted` audit row).)*

#### 6.1.11 `private.banned_subjects` (private, Core, new; section 03)
**Purpose:** keeps a ban effective after account deletion: the sign-in hook refuses a matching identity (section 08 §5.5 B8, §13.3).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `subject_hash` | bytea | no | — | PK; `HMAC-SHA256(ban_hash_key, tid ‖ ':' ‖ oid)`, key in Supabase Vault |
| `action_id` | uuid | no | — | the `moderation_actions` row of the ban, or of the suspension kept after a deletion; a random id when none exists, and for a ban decided on a departed member's report (so that lifting an older ban cannot remove it) (no FK) |
| `banned_at` | timestamptz | no | now() | |
| `until` | timestamptz | yes | — | *(B43 part 5b)* the end of a suspension kept after an account deletion (the member waits up to ten days for a suspension to end; one that outlasts them leaves this code, so they cannot return as a fresh, active account); null for a ban. The deletion job (every ten minutes) deletes the row once the date has passed |
| `report_ids` | uuid[] | no | `'{}'` | *(B43 part 5c)* the open reports a code kept after an account deletion waits for: a report that closes leaves the list (trigger on `public.reports`), and a code of kind `kept` with no end date that waits for nothing else is deleted; a ban's code (kind `ban`) is never deleted by a report closing, and a ban lifted while a report is open becomes a `kept` code instead of going |
| `kind` | text | no | `'ban'` | *(B43 part 5c)* `ban` (a ban's code, B40) or `kept` (a code kept after an account deletion for a suspension or open reports) |
| `decided_report_ids` | uuid[] | no | `'{}'` | *(B43 part 5d)* the reports whose decisions (`admin_sanction_departed`, ban) made the code a ban; empty for every other code. `admin_lift_departed_ban` finds the ban by one of them (no FK: a report can be purged first, and the lift still names it) and takes only that decision back; the ban ends with the last one |
| `underlying_action_id` | uuid | yes | — | *(B43 part 5d)* the `action_id` of an ordinary ban on the identity when a departed ban was decided over it (no FK); the lift of the decision gives that ban back, and the lift of that ban first leaves the decision standing |

- **RLS:** enabled, no policy. **Grants:** none. **Retention:** deleted when the ban is lifted; otherwise kept while the ban stands; a row with an `until` goes when the date has passed. **Inventory:** safety · **S** (a keyed hash, not an identifier) · system only · membership.

### 6.2 Places and calendar

#### 6.2.1 `campuses` (public, P1)
**Purpose:** the destinations. Version 1 covers **every USJ campus** (S0-30, APP-CONCEPT §1): every trip and every passenger pin is the member's area (a pin) ↔ **one** campus of this table, `to_campus` or `from_campus` (`trips.campus_id`, `trip_series.campus_id`, `passenger_requests.campus_id`); no campus ↔ campus trip and no free destination exist in the model. Opening or closing a campus is configuration (`active`), and **any number of rows may be active** (campus update, 2 Oct 2026: the old one-active-campus limit, section 06 AC-14, is removed). The seed is the researched list of 9 rows (`ui-design/docs/design/campuses.md` §1, §14.1 below).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `code` | text | no | — | unique; CHECK `code ~ '^[A-Z]{2,6}(-[A-Z]{2,4})?$'` [I]; USJ's own code, e.g. `'CST'`, `'CSM'`, `'CFDSS'`; `'CZB-TAA'` is ours for the Taanaïl site (USJ has none; campuses.md Q4) |
| `name` | text | no | — | `is_clean_text(name, 120)` (02 §1.2; 06 §9.7's 3–120, the minimum in `admin_upsert_campus`); English name, e.g. `'Science and Technology Campus'` |
| `short_name` | text | no | — | `is_clean_text(short_name, 40)`; e.g. `'CST Mar Roukoz'`, `'CSM Medical Sciences'` (the "Where to?" list, cards, buttons; added by the integration pass for sections 05–07) |
| `aliases` | text[] | no | `'{}'` | other codes or spellings matched by the "Where to?" search, e.g. `{CSS}` for CFDSS (campuses.md Q10); CHECK `cardinality(aliases) <= 5`; each element clean text of ≤ 40 characters, checked by `admin_upsert_campus` (campus update, new) |
| `address` | text | no | — | `is_clean_text(address, 200)` (02 §1.2; 06 §9.7's ≤ 200); the 2025-26 catalogue address |
| `location` | geography(Point,4326) | no | — | the **reference point**: where a trip to the campus ends and a trip from it starts until USJ names a gate (campuses.md Q1). None of the seeded points is a gate (they are OSM outline centroids, OSM named points or USJ Live-map pins, campuses.md §1); a gate, once known, is a `places` row of kind `campus_gate` (§6.2.2) |
| `geofence` | geography(Polygon,4326) | **yes** | null | the campus outline for the arrival geofence (Core since S0-58, build step B38c; the device adds `arrival.campus_buffer_m`, 50 m, section 04 D4-11). **Null = no outline known**: section 04's fallback circle of `arrival.campus_fallback_radius_m` (300 m) around `location` applies (campus update, 2 Oct 2026: was NOT NULL, which 04's fallback already contradicted). Seeded from OSM outlines for CST, CSM, CSH, CIS and CLS; null for CFDSS, CLN, CZB (building only) and CZB-TAA until USJ confirms (campuses.md Q9) |
| `timezone` | text | no | `'Asia/Beirut'` | CHECK `= 'Asia/Beirut'` in v1 |
| `active` | boolean | no | false | a new row starts closed; the seed sets all 9 active (campuses.md Q2) |
| `sort` | smallint | no | 0 | the order of USJ's campus page (CSM 1 … CZB-TAA 9); the "Where to?" list shows the member's recent campuses first (`get_my_recent_campuses()`, §7.1), then the others by `sort` |
| `updated_at` | timestamptz | no | `now()` | when the row was last saved, kept by the touch trigger `campuses_touch`; the console's stale-save check (`admin_upsert_campus`'s `expected_updated_at`, 06 §9.7; C07 part 2, 22 Dec 2026) |

- **Indexes:** GiST `(location)`, GiST `(geofence)` (null rows are not indexed). The trip, series and pin indexes that the search and the matching use already lead with `campus_id` (`trips (campus_id, direction, departure_at)`, `passenger_requests (campus_id, direction, needed_at)`, `impact_records (campus_id, occurred_on)`), so nine campuses need no new index [I].
- **Active rule:** `publish_trip` and `create_passenger_request` refuse an inactive campus, and `search_trips` and the "Where to?" list show active campuses only; closing a campus is refused while it still has a trip, series or open pin scheduled to or from it (`campus_in_use`, section 06 §9.7), and a temporary stop is a `closure` row of `holidays` with that `campus_id` (§6.2.3; DQ-7). Arrival is detected against the trip's own campus only (the geofence of `trips.campus_id` goes into the `start_live_session` payload, section 04 §6), so the three Rue de Damas campuses about 300 m apart (CSM, CSH, CIS; campuses.md Q5) are never confused.
- **RLS:** SELECT all rows (the console and old trips still name an inactive campus). No DML (`admin_upsert_campus`). **Grants:** `select` on all columns. **Retention / inventory:** reference · **R**.

#### 6.2.2 `places` (public, P1)
**Purpose:** optional named places (campus gates, highway exits, landmarks). They label pins, back the pin hint's "nearby corners" (section 08 V-8), seed the precomputed routes (PLAN F6) and place-name search (X7). A pin never has to be a place.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `name` | text | no | — | `is_clean_text(name, 120)`, e.g. `'Kaslik exit, Jounieh highway'` |
| `kind` | place_kind | no | — | |
| `location` | geography(Point,4326) | no | — | |
| `locality` | text | no | — | `is_clean_text(locality, 120)` (02 §1.2; 120 as `name` and `trip_series.home_label`), e.g. `'Kaslik'` |
| `district` | text | no | — | `in ('Beirut','Metn','Kesrouan','Baabda','Koura','Tripoli','Saida','Zahle','Other')` (campus update, 2 Oct 2026: the districts of the regional campuses CLN, CLS, CZB and CZB-TAA added [I]) |
| `campus_id` | uuid | yes | null | FK → `campuses(id)` (cascade); CHECK `(kind = 'campus_gate') = (campus_id is not null)` |
| `active` | boolean | no | true | |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Indexes:** GiST `(location) where active`; GIN trigram on `private.search_key(name, locality)`.
- **RLS:** SELECT `active` rows. No DML (`admin_upsert_place`, `admin_set_place_active`). **Grants:** `select` on all columns. **Retention / inventory:** reference · **R** (public places only, never a home).

#### 6.2.3 `holidays` (public, Core, new; sections 03 and 06)
**Purpose:** public and USJ holidays and closures, per campus or for all; repeating trips skip them (APP-CONCEPT §2).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `local_date` | date | no | — | |
| `campus_id` | uuid | yes | null | FK → `campuses(id)` (cascade); null = every campus |
| `name` | text | no | — | `is_clean_text(name, 120)` |
| `kind` | holiday_kind | no | — | |
| `confirmed` | boolean | no | true | false for lunar dates "to be confirmed" (section 03 §3.2) |
| `source_url` | text | yes | null | |
| `note` | text | yes | null | `is_clean_text(note, 300)` |
| `created_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique nulls not distinct (local_date, campus_id)`.
- **RLS:** SELECT all rows. No DML (`admin_upsert_holiday`, `admin_delete_holiday`; the effect on already materialised occurrences is section 03 §3.2: empty ones are cancelled, booked ones prompt their driver).
- **Grants:** `select` on all columns. **Retention:** rows older than 2 years deleted. **Inventory:** reference · **R**.

#### 6.2.4 `private.route_cache` (private, P1, new)
**Purpose:** OSRM results keyed by the ordered stop coordinates, so the demo path does not depend on OSRM (PLAN F6) and a weekly renewal reuses last week's route.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `key` | text | no | — | PK; `sha256(profile ‖ rounded coordinate sequence ‖ time-of-day bucket ‖ osrm_dataset_version)`; the key reveals no coordinate |
| `route_line` | geography(LineString,4326) | no | — | |
| `distance_m`, `duration_s` | integer | no | — | > 0 |
| `legs` | jsonb | no | — | `[{"distance_m": …, "duration_s": …}]` |
| `source` | text | no | — | `in ('osrm','seed')` (traffic-provider results are never stored, section 04 PV-3) |
| `pinned` | boolean | no | false | seeded place ↔ campus routes are never purged |
| `computed_at`, `last_used_at` | timestamptz | no | now() | |

- **RLS:** enabled, no policy. **Grants:** none (`svc.store_route`, private readers). **Retention:** unpinned rows unused for 30 days are deleted. **Inventory:** routing performance · **L** (a route can start at a home pin) · server only · membership.
- *As built Sat 26 Dec 2026 (B15):* the key has no time-of-day bucket, since OSRM's routes are free-flow (04 §3.3.5).
- *As built Wed 9 Dec 2026 (B15 part 4a; decisions log):* the reader is `svc.read_route(key)` (null on a miss; a hit touches `last_used_at`), since `trip-quote` calls in as `service_role` and reaches `svc` only; `svc.store_route` takes `key`, `route_line`, `distance_m`, `duration_s` and `legs` only (the server sets `source = 'osrm'`; a `source`, a pin or a traffic value is refused) and never overwrites a pinned row (`{stored: false}`). The 30-day purge comes with `private.job_privacy_retention` (B43).

### 6.3 Trips

#### 6.3.1 `trip_series` (public, Core)
**Purpose:** a weekly rule: weekdays + one local time + one direction (the return is a second rule), APP-CONCEPT §2. Occurrences are materialised into `trips` as they come within 7 days (section 03 §3.2).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `driver_id` | uuid | no | — | FK → `profiles(id)` (cascade; deletion requires the series ended first) |
| `vehicle_id` | uuid | yes | null | **X1**; FK → `vehicles(id)` (set null) |
| `campus_id` | uuid | no | — | FK → `campuses(id)` (restrict) |
| `direction` | trip_direction | no | — | |
| `home_pin` | geography(Point,4326) | yes | — | the driver's home-side pin: origin for `to_campus`, destination for `from_campus`; CHECK `status = 'ended' or home_pin is not null` |
| `home_label` | text | no | — | `is_clean_text(home_label, 120)` (nearest place or locality) |
| `weekdays` | smallint[] | no | — | `private.weekdays_ok(weekdays)` (ISO, 1 = Monday) |
| `local_departure_time` | time | no | — | CHECK `between '05:00' and '22:59'` (section 03 DL-6) |
| `local_latest_arrival_time` | time | yes | null | CHECK `(direction = 'to_campus') = (local_latest_arrival_time is not null)`; CHECK `local_latest_arrival_time - local_departure_time >= interval '1 minute' and local_latest_arrival_time <= '22:59' and local_latest_arrival_time - local_departure_time <= interval '3 hours'` (DL-6: no local trip time in the DST-affected 23:00–00:59 band; *as built Wed 9 Dec 2026, B29 part 1a: at least a minute, was `>`, so each occurrence meets `trips`' 60 s span*) |
| `tz` | text | no | `'Asia/Beirut'` | CHECK `= 'Asia/Beirut'` in v1 |
| `seats_total` | smallint | no | — | `between 1 and 4` |
| `price_mode` | price_mode | no | `'auto'` | **X3** |
| `price_cap_minor` | bigint | yes | null | **X3**; CHECK `(price_mode = 'lowered') = (price_cap_minor is not null)`, `price_cap_minor >= 0` |
| `instant_booking` | boolean | no | false | **X7** |
| `notes` | text | yes | null | `is_clean_text(notes, 300)` |
| `starts_on` | date | no | — | |
| `ends_on` | date | yes | null | CHECK `ends_on >= starts_on` |
| `skip_holidays` | boolean | no | true | |
| `status` | series_status | no | `'active'` | |
| `paused_until` | date | yes | null | CHECK `status = 'paused' or paused_until is null` |
| `materialised_through` | date | yes | null | |
| `route_line` | geography(LineString,4326) | yes | null | the base route (driver only), copied to each occurrence |
| `route_distance_m`, `route_duration_s` | integer | yes | null | |
| `edit_seq` | integer | no | 1 | |
| `created_at`, `updated_at` | timestamptz | no | now() | |
| `ended_at` | timestamptz | yes | null | CHECK `(status = 'ended') = (ended_at is not null)` |

- **Keys/indexes:** `(driver_id, status)`; `(status, materialised_through) where status in ('active','paused')` (generator).
- **RLS:** SELECT for the driver and for passengers with an active or paused standing booking on it (section 08 §6.3: the weekly rule reveals a routine, so the table is never in search; *amended Wed 23 Dec 2026, S0-58:* `get_trip` and `search_trips` carry only `series_weekdays`, the weekdays of the trip's own active, undetached series, for the person card). No DML (`publish_trip` with repeat, `update_trip_series`, `pause_trip_series`, `resume_trip_series`, `end_trip_series`, the materialisation job).
```sql
create policy trip_series_select on public.trip_series for select to authenticated using (
  driver_id = (select auth.uid()) or private.rls_series_member(id));
```
- **Grants:** `select` on all columns.
- **Retention:** the row (and its pin) is deleted 30 days after `ended_at` (its trips keep `series_id = null`); an active series keeps its pin.
- **Inventory:** repeating commute · **L** · the driver, standing passengers · membership.

#### 6.3.2 `trip_series_exceptions` (public, Core, new; section 03)
**Purpose:** dates a series skipped or overrode: `skip` (driver), `holiday_skip` (a holiday), `holiday_override` (drive anyway), `conflict_skip` (the driver already had an overlapping trip).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `series_id` | uuid | no | — | FK → `trip_series(id)` (cascade) |
| `local_date` | date | no | — | |
| `kind` | series_exception_kind | no | — | |
| `created_by` | uuid | yes | null | FK → `profiles(id)` (set null); null = system |
| `created_at` | timestamptz | no | now() | |

- **Keys:** `unique (series_id, local_date, kind)`. **RLS:** SELECT when `private.rls_series_member(series_id)`. No DML (`skip_series_date`, `override_holiday`, the job). **Grants:** `select` on all columns. **Retention:** 12 months after `local_date`. **Inventory:** repeating commute · **P** · the series' members · membership.

#### 6.3.3 `trips` (public, Core)
**Purpose:** one occurrence (one-off or materialised), the driver's pin ↔ one campus (`campus_id`, any active campus, S0-30): the unit that is searched, requested, booked, tracked, priced and settled.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `series_id` | uuid | yes | null | FK → `trip_series(id)` (set null) |
| `occurrence_date` | date | no | — | the local date of `departure_at` (set by the RPC or the job) |
| `detached` | boolean | no | false | edited on its own: series edits skip it |
| `driver_id` | uuid | yes | — | FK → `profiles(id)` (set null); CHECK `driver_id is not null or status in ('completed','cancelled','lapsed')` |
| `vehicle_id` | uuid | yes | null | **X1**; FK → `vehicles(id)` (set null) |
| `campus_id` | uuid | no | — | FK → `campuses(id)` (restrict) |
| `direction` | trip_direction | no | — | |
| `home_pin` | geography(Point,4326) | yes | — | CHECK `home_pin is not null or status in ('arrived','completed','cancelled','lapsed')` (nulled by retention, and when the driver is deleted: B43 part 5b) |
| `home_label` | text | no | — | `is_clean_text(home_label, 120)` |
| `departure_at` | timestamptz | no | — | publish RPC: within `[now() + trip.publish_min_lead (30 min), now() + 7 days]` (an edit: ≥ `now() + trip.min_lead`), local time 05:00–22:59 (03 DL-6, DL-16) |
| `latest_arrival_at` | timestamptz | yes | null | the promise "at the campus by …" (e.g. "at CST by 7:55"); CHECK `(direction = 'to_campus') = (latest_arrival_at is not null)`; CHECK `extract(epoch from latest_arrival_at - departure_at) between 60 and 10800` |
| `planned_arrival_at` | timestamptz | yes | null | ETA of the last stop on the current route |
| `window_end_at` | timestamptz | no | — | `coalesce(latest_arrival_at, planned_arrival_at, departure_at + 2 h) + 30 min`, set by the writer (overlap exclusion) |
| `seats_total` | smallint | no | — | `between 1 and 4` |
| `seats_booked` | smallint | no | 0 | CHECK `seats_booked between 0 and seats_total`; changed only with a booking's move into or out of an active state (section 03 §3.5) |
| `is_full` | boolean | no | generated | `generated always as (seats_booked >= seats_total) stored` |
| `status` | trip_status | no | `'scheduled'` | section 03 §3.1 |
| `route_line` | geography(LineString,4326) | yes | null | the current route through every pending stop |
| `route_distance_m`, `route_duration_s` | integer | yes | null | |
| `base_distance_m`, `base_duration_s` | integer | yes | null | the driver-only route (detour baseline, Impact USJ) |
| `route_version` | integer | no | 0 | +1 on every stop or route change (quotes are checked against it) |
| `route_status` | route_status | no | `'ready'` | `estimated` (OSRM was unreachable), `stale` (a recompute is pending) (section 04 §3.2) |
| `osrm_dataset_version` | text | yes | null | the OSRM extract that computed `route_line` (section 04 §2.3) |
| `edit_seq` | integer | no | 1 | +1 on every driver edit (optimistic concurrency and "what changed") |
| `notes` | text | yes | null | `is_clean_text(notes, 300)` |
| `instant_booking` | boolean | no | false | **X7** |
| `payment_mode` | payment_mode | no | `'none'` | `wallet` only when X6 is on at publish time |
| `boarding_at`, `started_at`, `arrived_at`, `completed_at` | timestamptz | yes | null | state timestamps (`started_at` is also set when the trip clock starts the trip at `departure_at`) |
| `driver_started_at` | timestamptz | yes | null | **new, S0-58**: set once, only by the driver's `start_trip` (section 03 TR-3), never by the trip clock; null = "Ride hasn't started yet" for the passengers |
| `arrival_source` | arrival_source | yes | null | |
| `cancelled_at` | timestamptz | yes | null | CHECK `(status = 'cancelled') = (cancelled_at is not null)` |
| `cancelled_by` | actor_kind | yes | null | `member` = the driver |
| `cancel_reason_code` | cancel_reason | yes | null | |
| `cancel_reason_text` | text | yes | null | `is_clean_text(cancel_reason_text, 140)`; required when the cancellation is late; shown to passengers |
| `late_cancel` | boolean | yes | null | driver cancelled < 12 h before departure with ≥ 1 active booking |
| `late_status` | late_status | yes | null | Core (S0-58, B38c); to-campus only (section 04 D4-12) |
| `late_by_s` | integer | yes | null | Core (S0-58, B38c); arrival − `latest_arrival_at`, floored at 0 |
| `final_paid_seats` | smallint | yes | null | **X3/X6**; frozen at `arrived`, or at an interruption; counts the `disputed` seats (section 03 §2; B68, Thu 24 Dec 2026) |
| `price_mode` | price_mode | no | `'auto'` | **X3** |
| `price_cap_minor` | bigint | yes | null | **X3**; the driver's lower-only cap |
| `energy_cost_lbp` | bigint | yes | null | **X3**; whole-trip energy cost on the base route |
| `cap_total_minor` | bigint | yes | null | **X3**; the hidden legal ceiling for the trip |
| `peak_applied` | boolean | yes | null | **X3**; frozen at publish or at a time or pin edit (section 04 §7) |
| `pricing_settings_version` | integer | yes | null | **X3**; FK → `pricing_settings(version)` |
| `fuel_price_id`, `electricity_price_id`, `fx_rate_id` | bigint | yes | null | **X3**; FKs to the approved rows used |
| `final_distance_m`, `detour_m` | integer | yes | null | **X3** Impact USJ, frozen at completion |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:**
  - `unique (series_id, occurrence_date) where series_id is not null` (the materialiser is idempotent; a cancelled occurrence is not recreated);
  - `exclude using gist (driver_id with =, tstzrange(departure_at, window_end_at) with &&) where (status in ('scheduled','boarding','in_progress'))` (btree_gist): no two overlapping trips per driver;
  - GiST `(route_line) where status = 'scheduled'` (the corridor prefilter, section 04 D4-1);
  - `(campus_id, direction, departure_at) where status = 'scheduled'` (search window);
  - `(driver_id, status, departure_at)`; `(status, departure_at)` (trip clock); `(series_id)`.
- **RLS:** SELECT for the driver, the trip's participants, members with a pending request or invite on it, and a passenger whose booking was cancelled less than 24 h ago (the trip row only) (section 08 §6.3). Everyone else finds trips only through `search_trips`, so the table cannot be paged. No DML (`publish_trip`, `update_trip`, `cancel_trip`, `start_trip`, `interrupt_trip`, `admin_security_cancel`, the jobs).
```sql
create policy trips_select on public.trips for select to authenticated using (
  driver_id = (select auth.uid()) or private.rls_trip_linked(id));
```
- **Grants:** `select` on every column **except** `cap_total_minor` and `energy_cost_lbp` (the hidden ceiling and its input; admins read them through `admin_preview_seat_share`). *Amended Thu 24 Dec 2026 (decisions log): nor `cancel_reason_code`; `list_my_trips` gives a driver their own trip's reason, and a rider the booking's or, when the driver cancels the trip, the driver's, with private reasons shown as `other`.*
- *As built Tue 1 Dec 2026 (B33 part 2b review round 1; decisions log): interim, fail closed; waits for the student (doc item 19 (f)):* `route_line` is not granted either, since after an accept it runs through every rider's exact pickup (08 V-4, V-9); the driver reads it through `get_trip`, a requester gets none.
- **Retention:** `home_pin` and `route_line` nulled 30 days after the trip ends (labels and distances kept for statistics); after 12 months `driver_id` is set null (pseudonymised) and the row stays for Impact USJ.
- **Inventory:** the offer, matching, history, Impact USJ · **L** (home-side pin, route) + **M** (the driver) · the car and its requesters; strangers through the capped search · membership.

*As built Wed 23 Dec 2026 (B29 part 3; decisions log):* `private.series_trip_times(trip_id, local_departure, local_latest_arrival)` holds each series occurrence's Beirut wall time (`timestamp`, no zone), written by triggers on `trips` when the occurrence is made and when an edit changes a time, deleted with the trip; server only (RLS on, no policy, no grant). `dst-reanchor` reads it (03 §1.5).

#### 6.3.4 `trip_stops` (public, Core)
**Purpose:** the ordered waypoints (APP-CONCEPT §2 "Stops"): `to_campus` = `origin` (driver's pin) → `pickup` × n → `destination` (campus); `from_campus` = `origin` (campus) → `dropoff` × n → `destination` (driver's pin). At most `seats_total` passenger stops (section 03 §3.7).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `trip_id` | uuid | no | — | FK → `trips(id)` (cascade) |
| `seq` | smallint | no | — | `between 0 and 5` |
| `kind` | stop_kind | no | — | |
| `booking_id` | uuid | yes | null | FK → `bookings(id)` (cascade); unique; CHECK `(kind in ('pickup','dropoff')) = (booking_id is not null)` |
| `owner_id` | uuid | yes | null | FK → `profiles(id)` (set null): the passenger for pickups and drop-offs, the driver for the driver's pin, null for the campus |
| `point` | geography(Point,4326) | yes | — | nulled by retention |
| `label` | text | no | — | `is_clean_text(label, 120)` |
| `planned_eta_at` | timestamptz | yes | null | from the current route |
| `promised_at` | timestamptz | yes | null | pickups only: never moved earlier automatically (section 03 DL-2); CHECK `kind = 'pickup' or promised_at is null` |
| `leg_distance_m`, `leg_duration_s` | integer | yes | null | from the previous stop |
| `status` | stop_status | no | `'pending'` | a cancelled or absent passenger's stop becomes `removed` (kept for the timeline) |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (trip_id, seq) where status <> 'removed'` (the writer renumbers in two passes inside one transaction); `unique (trip_id, kind) where kind in ('origin','destination')`; `(trip_id)`; `(owner_id)`.
- **RLS:** SELECT for the trip's driver and participants and for pending requesters and invitees; not for cancelled passengers (section 08 §6.3). **Names come only from `get_trip`**: the two owner columns are not granted, so a requester sees points and labels but not whose they are; participants get names from `get_trip` (§7.1, section 08 V-4). No DML (quote-applying RPCs, cancellation and no-show functions, `svc.apply_route_recompute`).
```sql
create policy trip_stops_select on public.trip_stops for select to authenticated using (
  private.rls_trip_participant(trip_id) or private.rls_trip_requester(trip_id));
```
- *Amended Sat 28 Nov 2026 (B31 part 1a, review round 2; decisions log):* a pending requester or invitee reads **no** `trip_stops` row directly: the column grant would give it each stop's legs and `seq`, which with the trip's route line place another rider's exact pickup (BUILD-STEPS B31, 08 V-9). The policy stays `using (private.rls_trip_participant(trip_id))`; the trip's ends, `origin` and `destination` in the trip's direction (the driver's pin and the campus), reach a requester through `get_trip` (B31 part 1c) without legs or `seq`, and the other stops as V-9's areas. This replaces the round 1 note of the same day (the two ends readable in the table).
- **Grants:** `select (id, trip_id, seq, kind, point, label, planned_eta_at, promised_at, leg_distance_m, leg_duration_s, status)`; not `owner_id`, not `booking_id`.
- **Retention:** `point` nulled 30 days after the trip ends; rows deleted with the trip's pseudonymisation at 12 months.
- **Inventory:** route and pickup points · **L** · the car (with names, via RPC), linked requesters (without names), strangers through the capped search (without names) · membership.

#### 6.3.5 `trip_changes` (public, Core, append-only, new; section 05)
**Purpose:** "every edit notifies the accepted passengers, who may then cancel for free" (APP-CONCEPT §2). One row per edit, so the app can show *what* changed (section 05 M32).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `trip_id` | uuid | no | — | FK → `trips(id)` (cascade) |
| `edit_seq` | integer | no | — | the trip's `edit_seq` after this change |
| `changed_by` | uuid | yes | null | **no FK**; null for system edits (DST re-anchor, section 03 §1.5) |
| `actor` | actor_kind | no | — | |
| `fields` | jsonb | no | — | `{"departure_at": [old, new], "latest_arrival_at": […], "seats_total": […], "home_label": […], "notes": […], "price_cap_minor": […]}`; a moved pin is `{"home_pin_moved_m": 420}`, never coordinates |
| `shifted_stops` | jsonb | no | `'[]'` | `[{"booking_id": …, "shift_s": 360}]` for pickups moved beyond `route.shift_notify_threshold_s` (DL-3) |
| `created_at` | timestamptz | no | now() | |

- **Keys:** `unique (trip_id, edit_seq)`. **RLS:** SELECT when `private.rls_trip_participant(trip_id)`. No DML (`update_trip`, `update_trip_series`, quote-applying RPCs, `job_dst_reanchor`). **Grants:** `select` on all columns. **Retention:** with the trip. **Inventory:** transparency of edits · **M** · the car · membership.

### 6.4 Matching and bookings

#### 6.4.1 `passenger_requests` (public, Core)
**Purpose:** a passenger's request pin: pickup (or drop-off) pin, direction, the time needed (APP-CONCEPT §2). Drivers see matching pins only through `search_passenger_requests` for one of their own scheduled trips (section 03 §3.3, section 08 V-3).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `passenger_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `campus_id` | uuid | no | — | FK → `campuses(id)` (restrict) |
| `direction` | trip_direction | no | — | |
| `pin` | geography(Point,4326) | no | — | pickup (`to_campus`) or drop-off (`from_campus`) |
| `pin_label` | text | no | — | `is_clean_text(pin_label, 120)` |
| `time_kind` | time_kind | no | — | `arrive_by` for `to_campus`, `depart_at` for `from_campus` (CHECK) |
| `local_date` | date | no | — | |
| `local_time` | time | no | — | CHECK `between '05:00' and '22:59'` |
| `needed_at` | timestamptz | no | — | `(local_date + local_time) at time zone 'Asia/Beirut'` |
| `note` | text | yes | null | `is_clean_text(note, 200)` |
| `status` | passenger_request_status | no | `'open'` | section 03 §3.3 |
| `matched_booking_id` | uuid | yes | null | FK → `bookings(id)` (set null); CHECK `status <> 'matched' or matched_booking_id is not null` |
| `expires_at` | timestamptz | no | — | `needed_at − 15 min` (`request.expiry_before_departure`, 03 DL-11) |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** `(passenger_id) where status = 'open'` (≤ 5 open pins, section 03 PR-1); GiST `(pin) where status = 'open'`; `(campus_id, direction, needed_at) where status = 'open'`; `(expires_at) where status = 'open'`.
- **RLS:** SELECT for the owner and for a driver who sent an invite from this pin (section 08 §6.3). No DML (`create_passenger_request`, `cancel_passenger_request`, the expiry job).
```sql
create policy passenger_requests_select on public.passenger_requests for select to authenticated using (
  passenger_id = (select auth.uid())
  or exists (select 1 from public.ride_requests r
             where r.passenger_request_id = passenger_requests.id
               and r.kind = 'invite' and r.driver_id = (select auth.uid())));
```
- **Grants:** `select` on all columns.
- **Retention:** deleted 7 days after `needed_at` (section 08 §20.4). **Inventory:** demand signal, matching · **L** · the owner; matching drivers through the capped RPC · membership.
- *As built Thu 17 Dec 2026 (B32 part 1a; decisions log):* the policy has the owner's branch only until B32 part 3 adds `ride_requests.passenger_request_id`; the inviting driver's branch then comes without the `pin` and `pin_label` columns, since S0-96 releases the exact point only once the invite is accepted (08 V-3). Two CHECKs are added: `needed_at = (local_date + local_time) at time zone 'Asia/Beirut'` and `expires_at < needed_at`. One more key, `(passenger_id, created_at desc)`, serves the owner's list (05 M13 Sent). The trigger is `private.touch_updated_at`. The 7-day deletion is B43's retention job.
- *As built Thu 17 Dec 2026 (B32 part 3a; decisions log):* the policy now has the inviting driver's branch (`private.rls_pin_inviter`: a pending or accepted invite from the pin, its passenger outside the caller's block set, the caller active). `pin` and `pin_label` leave the column grant for every reader, so the inviting driver reads the row without them and the owner reads its own point and label through the pin RPCs; the exact point reaches the driver only through the accepted invite (S0-96, 08 V-3).
- *As built Sun 27 Dec 2026 (decisions log):* a pending invite counts only while `expires_at > now()`.

#### 6.4.2 `private.route_quotes` (private, Core, new)
**Purpose:** the immutable, server-computed numbers between "look" and "commit": the new stop order, ETAs, detour, the time-promise check and (X3) the price seen (section 03 §3.7). Written by the quote Edge Function through `svc.store_route_quote`; applied only if `route_version` is unchanged and the quote has not expired.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `trip_id` | uuid | yes | — | FK → `trips(id)` (cascade); null for a publish quote |
| `route_version` | integer | yes | — | `trips.route_version` at quote time |
| `mode` | text | no | — | `in ('publish','insert','edit','invite','recompute')` |
| `subject_request_id` | uuid | yes | null | the ride request it prices |
| `subject_passenger_request_id` | uuid | yes | null | the pin an invite comes from |
| `requested_by` | uuid | no | — | the caller (a request may only use its own quote) |
| `inputs_hash` | text | no | — | sha256 of the inputs (reuse within the TTL) |
| `stops` | jsonb | no | — | `[{"seq", "kind", "point": [lng, lat], "label", "eta_at", "promised_at"}]` |
| `route_line` | geography(LineString,4326) | no | — | |
| `distance_m`, `duration_s`, `detour_m`, `detour_s` | integer | no | — | detours ≥ 0 |
| `campus_eta_at` | timestamptz | yes | null | |
| `breaks_promise` | boolean | no | false | |
| `late_by_s` | integer | yes | null | |
| `shifts` | jsonb | no | `'[]'` | `[{"stop_id": …, "shift_s": …}]` |
| `provider` | text | no | — | `in ('osrm','fallback')`: a traffic-provider result is never stored (Mapbox Product Terms §2.10.1; section 04 PV-3, N6) |
| `base_distance_m`, `base_duration_s`, `direct_distance_m` | integer | yes | null | the driver-only route and the passenger's own pin ↔ campus distance (section 04 §3.3, Impact USJ) |
| `osrm_dataset_version` | text | yes | null | |
| `estimated` | boolean | no | false | |
| `price_seen_minor` | bigint | yes | null | **X3** |
| `created_at` | timestamptz | no | now() | |
| `expires_at` | timestamptz | no | — | `created_at + route.quote_ttl` (10 min) |

- **Indexes:** `(trip_id, created_at desc)`; `(requested_by, inputs_hash)`. **RLS:** enabled, no policy. **Grants:** none. **Retention:** deleted after 1 day. **Inventory:** matching computation · **L** · server only · membership.
- *As built Sat 28 Nov 2026 (B33 part 2a; decisions log):* an `insert` quote's `stops` carry, beside the keys above, each existing stop's `stop_id` (a lower-case uuid) and, on every stop after the start, both `leg_distance_m` and `leg_duration_s` (the start has none) (applying the quote writes the legs, section 03 §3.7, 04 §3.3.3); the new stop has no `stop_id` and no `promised_at` (set at acceptance). `subject_request_id` names the pending request it prices, and storing the quote writes that request's `latest_quote_id`, detour, ETAs and `breaks_promise` (§6.4.3).

#### 6.4.3 `ride_requests` (public, Core)
**Purpose:** a passenger → trip **request** or a driver → passenger **invite** (`kind`), with an optional note (200 characters) and an expiry (APP-CONCEPT §2 "Matching"; section 03 §3.4).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `kind` | ride_request_kind | no | — | |
| `trip_id` | uuid | no | — | FK → `trips(id)` (cascade) |
| `passenger_id` | uuid | yes | — | FK → `profiles(id)` (set null); CHECK `passenger_id is not null or status <> 'pending'` |
| `driver_id` | uuid | yes | — | FK → `profiles(id)` (set null); copy of `trips.driver_id`; CHECK `passenger_id <> driver_id` |
| `passenger_request_id` | uuid | yes | null | FK → `passenger_requests(id)` (set null); CHECK `kind = 'request' or passenger_request_id is not null` (an invite comes from a pin) |
| `scope` | request_scope | no | `'occurrence'` | `weekly` only when the trip has a `series_id` (checked by the RPC) |
| `pickup_point` | geography(Point,4326) | yes | — | nulled by retention |
| `pickup_label` | text | no | — | `is_clean_text(pickup_label, 120)` |
| `note` | text | yes | null | `is_clean_text(note, 200)`; plain text only |
| `status` | ride_request_status | no | `'pending'` | |
| `closed_reason` | text | yes | null | e.g. `sibling_accepted`, `pin_matched`, `stale_invite`, `trip_cancelled`, `blocked`, `party_inactive` |
| `expires_at` | timestamptz | no | — | `least(trips.departure_at − 15 min, created_at + 12 h)` (APP-CONCEPT; 03 DL-11); recomputed on a trip edit |
| `invite_quote_id`, `latest_quote_id` | uuid | yes | null | no FK (quotes are purged daily) |
| `weekly_weekday` | smallint | yes | null | *(as built Thu 24 Dec 2026, B37 part 2, round 2)* ISO weekday 1..7 of the occurrence's Beirut date when a `weekly` request was made; set only with `scope = 'weekly'` (CHECK); the accept refuses a weekly request whose occurrence has since moved to another day |
| `detour_m`, `detour_s` | integer | yes | null | from the latest quote (shown to the driver) |
| `pickup_eta_at`, `campus_eta_at` | timestamptz | yes | null | |
| `breaks_promise` | boolean | no | false | |
| `price_seen_minor` | bigint | yes | null | **X3**; never raised (section 03 §2) |
| `booking_id` | uuid | yes | null | FK → `bookings(id)` (set null); unique; CHECK `status <> 'accepted' or booking_id is not null` |
| `decided_at` | timestamptz | yes | null | |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (trip_id, passenger_id) where status = 'pending'` (`duplicate_request`); `(driver_id, status, created_at desc)`; `(passenger_id, status, created_at desc)`; `(trip_id, status)`; `(expires_at) where status = 'pending'`; `(driver_id, passenger_id) where status = 'pending'` and `(passenger_id, driver_id) where status = 'pending'` (ride context).
- **RLS:** SELECT for the passenger and the driver. No DML (`create_ride_request`, `create_invite`, `accept_ride_request`, `decline_ride_request`, `withdraw_ride_request`, the expiry job). Sibling withdrawal (APP-CONCEPT: "the others are withdrawn automatically") happens inside the accepting transaction.
```sql
create policy ride_requests_select on public.ride_requests for select to authenticated using (
  passenger_id = (select auth.uid()) or driver_id = (select auth.uid()));
```
- *Amended Sat 28 Nov 2026 (B31, review round 2; decisions log):* a block either way hides the row from both members (DM-7, 03 §3.17, 08 V-5), so a driver never keeps a blocker's exact pickup and note. As built, each branch adds the other member not in `private.rls_block_set()` (or null).
- *As built Thu 17 Dec 2026 (B32 part 3a; decisions log):* the CHECK is `kind = 'request' or passenger_request_id is not null or status <> 'pending'`: the pin's deletion (7 days after its time, 08 §20.4) sets the link null on a closed invite, which the plain form would refuse. B43's retention job leaves a pin while a pending invite still names it (the expiry job closes the invite first): the CHECK refuses a pending invite without one. `passenger_request_id` joins the column grant (its owner and its inviting driver know the pin); `invite_quote_id` stays out like `latest_quote_id`. An invite holds no point before acceptance: `pickup_point` is null and `pickup_label` the pin's area locality. `private.route_quotes` gains `subject_passenger_request_id` for an invite quote (§6.4.2).
- **Grants:** `select` on all columns. *Amended Tue 15 Dec 2026 (issue #216, B33; decisions log): `select` on every column but the latest quote's (`latest_quote_id`, `detour_m`, `detour_s`, `pickup_eta_at`, `campus_eta_at`, `breaks_promise`), which are computed over the trip's live stops and so reach the driver only through a definer RPC's DTO (08 V-4, V-9); a column added later joins the grant in its own migration.*
- **Retention:** `pickup_point` nulled 30 days after the trip ends; `declined`, `withdrawn`, `expired` and `cancelled` rows deleted after 30 days (section 08 §20.4); `accepted` rows follow their booking.
- **Inventory:** the pre-acceptance exchange · **L** + **M** · the two members · membership.

#### 6.4.4 `series_bookings` (public, Core, new; section 03)
**Purpose:** a standing weekly booking ("every Monday"): one weekday of a series, renewed in the same transaction that materialises each occurrence, until either side stops it (APP-CONCEPT §2 "Horizon"; section 03 §3.6, DL-8, DL-14).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `series_id` | uuid | no | — | FK → `trip_series(id)` (cascade) |
| `passenger_id` | uuid | yes | — | FK → `profiles(id)` (set null, but a before-delete trigger on `profiles` deletes the passenger's seats first, *as built Thu 24 Dec 2026, B37 part 1b*); CHECK `passenger_id is not null or status = 'ended'` |
| `driver_id` | uuid | yes | — | FK → `profiles(id)` (set null); copy of the series' driver |
| `weekday` | smallint | no | — | `between 1 and 7`; one of the series' weekdays (RPC) |
| `pickup_point` | geography(Point,4326) | yes | — | nulled 30 days after `ended_at` |
| `pickup_label` | text | no | — | |
| `pickup_offset_s` | integer | no | — | pickup ETA − departure, from the accepted quote |
| `status` | series_booking_status | no | `'active'` | |
| `ended_reason` | text | yes | null | |
| `consecutive_unfunded` | smallint | no | 0 | **X6**; 2 ends it (section 03 BK-4) |
| `created_from_request_id` | uuid | yes | null | FK → `ride_requests(id)` (set null) |
| `created_at`, `updated_at` | timestamptz | no | now() | |
| `ended_at` | timestamptz | yes | null | CHECK `(status = 'ended') = (ended_at is not null)` |

- **Keys/indexes:** `unique (series_id, passenger_id, weekday) where status in ('active','paused')`; `(series_id, weekday) where status = 'active'` (renewal); `(passenger_id, status)`.
- **RLS:** SELECT for the passenger and the driver. No DML (created inside the accept RPCs with `scope = 'weekly'`; `end_series_booking`; the renewal and moderation paths).
- **Grants:** `select` on all columns. **Retention:** deleted 12 months after `ended_at`. **Inventory:** standing commute agreement · **L** · the two members · membership.
- *As built Wed 23 Dec 2026 (B37 part 1; decisions log):* the table, its index set and the edges of §9 as above; the policy is the passenger's and the driver's own rows with the block clause of `bookings_select` (DM-7: a block, either way, hides the standing seat, as it hides a booking), and has no write policy; `ended_reason` is clean text of at most 120 characters. `private.rls_series_member` now also answers true for a passenger with an active or paused standing booking, so such a passenger reads the series and its skipped dates (§5.3); as `rls_trip_participant`, that branch needs an active caller and no block between the passenger and the series' driver (DM-7, DM-8). The all-column grant of §6.3.1 is kept, so a standing passenger reads `trip_series.route_line` (the base route, which §6.3.1 calls "driver only"): `get_trip` already gives the same line to a passenger with a seat, and no pickup lies on it; narrowing the grant by column, as B33 did for `trips.route_line`, is left to the student's word (decisions log). `bookings.series_booking_id` exists, with its index. No function creates a row yet (parts 2 to 4). A deleted passenger's rows go with the profile (*as built Thu 24 Dec 2026, B37 part 1b, decisions log*: a before-delete trigger on `profiles`, `private.delete_member_seats`, deletes them, because a set null alone left the pickup readable to a driver the passenger had blocked, as a block's row goes with its blocker); a deleted driver's seats end and go with the series (cascade), and `private.deletion_effects` ends a deleting member's live seats at request time, under the reason `ended_by_passenger` or `series_ended`, so no reason says anything about the account. A member scheduled for deletion starts no seat (`private.refuse_scheduled_deletion`). Owed by the later parts: the 12-month and 30-day retention steps for the table, nulling `bookings.series_booking_id` in `job_pseudonymise_history`, and standing seats in the data export.

#### 6.4.5 `bookings` (public, Core)
**Purpose:** one seat on one occurrence (one seat per member). The anchor for the stop, the chat, reliability, ratings, arrival and money (section 03 §3.5).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `trip_id` | uuid | no | — | FK → `trips(id)` (restrict) |
| `passenger_id` | uuid | yes | — | FK → `profiles(id)` (set null); CHECK `passenger_id is not null or status in ('completed','no_show','driver_no_show','cancelled_by_passenger','cancelled_by_driver','cancelled_by_system')` |
| `driver_id` | uuid | yes | — | FK → `profiles(id)` (set null); copy of `trips.driver_id` |
| `ride_request_id` | uuid | yes | null | FK → `ride_requests(id)` (set null); unique; null for weekly renewals |
| `series_booking_id` | uuid | yes | null | FK → `series_bookings(id)` (set null) |
| `status` | booking_status | no | `'confirmed'` | section 03 §3.5 |
| `status_before_dispute` | booking_status | yes | null | CHECK `(status = 'disputed') = (status_before_dispute is not null)` |
| `pickup_stop_id` | uuid | yes | null | FK → `trip_stops(id)` (set null); its `promised_at` is the pickup time (to-campus) |
| `pickup_label` | text | no | — | kept for history after the stop's point is nulled |
| `pickup_offset_s` | integer | yes | null | |
| `window_start_at`, `window_end_at` | timestamptz | no | — | **snapshot** of the trip window at confirmation (overlap exclusion); a later driver edit does not refresh it, because a refresh could make the *driver's* edit fail on a passenger's other booking. The accept RPCs check overlaps against live trip times (section 03 `booking_conflict`); an edited trip gives its passengers a free cancel anyway (critic pass) |
| `confirmed_at` | timestamptz | no | now() | |
| `edit_seq_seen` | integer | no | — | `trips.edit_seq` at confirmation or at the last `acknowledge_trip_change` |
| `free_cancel_until` | timestamptz | yes | null | set to the departure by an edit, a stop shift beyond the threshold or a renewal whose price rose; a cancellation before it is never late (section 03 DL-3) |
| `at_pickup_at` | timestamptz | yes | null | the driver's "I'm here" (section 03 DL-1) |
| `boarded_at`, `completed_at` | timestamptz | yes | null | |
| `arrival_source` | arrival_source | yes | null | |
| `absent_marked_at`, `driver_no_show_reported_at` | timestamptz | yes | null | |
| `pickup_code_at` | timestamptz | yes | null | when the driver typed the matching pickup code (section 03 BK-5 by code); only such a booking earns the Verified mark (section 03 DL-19). *Added Wed 16 Dec 2026 (the student's decision, the pickup code)* |
| `cancelled_at` | timestamptz | yes | null | CHECK `(status in ('cancelled_by_passenger','cancelled_by_driver','cancelled_by_system')) = (cancelled_at is not null)` (explicit list: an enum-to-text cast is not immutable [I]) |
| `cancel_reason_code` | cancel_reason | yes | null | |
| `cancel_reason_text` | text | yes | null | `is_clean_text(cancel_reason_text, 140)` |
| `cancel_lead_s` | integer | yes | null | seconds between the cancellation and `trips.departure_at` |
| `late_cancel` | boolean | yes | null | per `rules_snapshot` (passenger < 2 h, driver < 12 h) |
| `late_by_s` | integer | yes | null | Core (S0-58, B38c); copied from the trip (read by the X6 late-arrival refund) |
| `leg_duration_s` | integer | yes | null | on-board duration from the quote (arrival plausibility, research 12 §1.5) |
| `payment_mode` | payment_mode | no | `'none'` | |
| `currency` | char(3) | no | `'USD'` | |
| `price_locked_minor` | bigint | yes | null | **X3**; `min(price_seen, price at acceptance)`, the hold (section 03 §2, DL-7) |
| `price_final_minor` | bigint | yes | null | **X3/X6**; at settlement |
| `pricing_settings_version` | integer | yes | null | **X3**; frozen at acceptance |
| `fuel_price_id`, `electricity_price_id`, `fx_rate_id` | bigint | yes | null | **X3**; frozen at acceptance (research 11 §1.6) |
| `rules_snapshot` | jsonb | no | `'{}'` | the cancellation, no-show, late-arrival and release settings in force at confirmation (section 03 §1.6) |
| `direct_distance_m`, `on_board_distance_m` | integer | yes | null | **X3** Impact USJ, frozen at completion |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:**
  - `unique (trip_id, passenger_id) where status in ('awaiting_funds','confirmed','boarded')`;
  - `exclude using gist (passenger_id with =, tstzrange(window_start_at, window_end_at) with &&) where (status in ('awaiting_funds','confirmed','boarded'))`: no double booking (the RPC also refuses a booking that overlaps the member's own driven trip);
  - `(passenger_id, status, window_start_at)`, `(driver_id, status, window_start_at)`, `(trip_id, status)`, `(trip_id, passenger_id)`, `(passenger_id, trip_id)`, `(series_booking_id)`;
  - `(status, window_start_at) where status in ('awaiting_funds','confirmed','boarded')` (reminders, clock).
- **RLS:** SELECT for the passenger and the driver. Co-passengers never read each other's bookings; they see each other's names through `get_trip`. No DML (accept RPCs, `cancel_booking`, `remove_passenger`, `acknowledge_trip_change`, `signal_at_pickup`, `mark_boarded`, `mark_absent`, `report_driver_no_show`, `report_arrival`, `confirm_arrival`, `open_contest`, `admin_resolve_dispute`, jobs).
```sql
create policy bookings_select on public.bookings for select to authenticated using (
  passenger_id = (select auth.uid()) or driver_id = (select auth.uid()));
```
- **Grants:** `select` on all columns.
- **Retention:** after 12 months `passenger_id` and `driver_id` are set null; distances and amounts stay (Impact USJ; money follows §10.3).
- **Inventory:** the seat agreement, penalties, settlement · **M** · the two members · membership (+ legal for amounts from X6).
- *As built Sat 28 Nov 2026 (B33 part 1a; decisions log):* this part's Core columns only (`series_booking_id` comes with B37; the cancellation reasons, `cancel_lead_s` and `late_cancel` with B36; the trip-day columns with B38; `late_by_s` with B38c; the X3 columns with X3), `booking_status` without `awaiting_funds` until X6-DB, so the keys and the exclusion read `status in ('confirmed', 'boarded')`. Two CHECKs are added: `pickup_label` follows the stop's `is_clean_text(…, 120)`, and `window_end_at > window_start_at` (the exclusion's range, as `trips_window_chk`).
- *As built Sat 28 Nov 2026 (B33 part 1a, review round 2; DM-7; waits for the student, doc item 21 (j)):* `bookings_select` also excludes a block, either way, as B31 made `ride_requests_select`: each branch needs the other member null or outside `private.rls_block_set()`, so after a block neither member reads their shared bookings, past ones included. Whether a passenger keeps reading their own past booking after blocking is the student's; built B31-consistent meanwhile.

#### 6.4.6 `private.pickup_codes` (private, Core, new Wed 16 Dec 2026)
**Purpose:** each booking's 4-digit pickup code (the student's decision of Wed 16 Dec 2026; section 03 DL-19, BK-5, §4.7). The server makes it on first use and keeps it; only the booking's passenger reads it, through `get_pickup_code`; the driver only sends a guess to `submit_pickup_code`.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `booking_id` | uuid | no | — | PK; FK → `bookings(id)` (cascade) |
| `code` | text | no | — | CHECK `code ~ '^[0-9]{4}$'`; 32 random bits of `gen_random_uuid()` modulo 10 000 |
| `wrong_tries` | smallint | no | 0 | CHECK `0..5`; after 5 the code is closed |
| `last_client_event_id` | uuid | yes | null | a retried wrong guess costs one try only |
| `created_at` | timestamptz | no | now() | |

- **RLS:** enabled, no policy. **Grants:** none (server only).
- **Retention:** with its booking. **Inventory:** the pickup code · **M** · system only · membership.

### 6.5 Chat

#### 6.5.1 `conversations` (public, Core)
**Purpose:** the 1:1 driver ↔ passenger thread of one booking. It opens when the booking is confirmed, is read-only a week (168 h) after the trip's window ends (S0-126; 2 h after a cancellation) and is deleted 30 days after the trip unless under report (APP-CONCEPT §2; section 03 §3.15). Group chat (X7) will add `kind = 'trip_group'` and `conversation_members`, designed with X7. *Designed Tue 15 Dec 2026 (B89, the X7 design pass): `docs/design/review-log.md` X7-3 (the group beside each 1:1 chat, the roster table, per-pair block filtering, the topic rotation).*

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK; the Realtime topic suffix `conversation:<id>` |
| `trip_id` | uuid | no | — | FK → `trips(id)` (cascade) |
| `booking_id` | uuid | no | — | FK → `bookings(id)` (cascade); unique |
| `driver_id` | uuid | yes | — | FK → `profiles(id)` (set null) |
| `passenger_id` | uuid | yes | — | FK → `profiles(id)` (set null) |
| `opened_at` | timestamptz | no | now() | |
| `read_only_at` | timestamptz | no | — | `window_end_at + chat.read_only_after_trip` (168 h: a week since S0-126, as built in B35), or cancellation + `chat.read_only_after_cancel` (2 h); a block sets it to now |
| `purge_after` | timestamptz | no | — | trip end + `chat.purge_after_trip` (30 days); fixed at completion (section 03 TR-8) |
| `closed_reason` | text | yes | null | `in ('booking_cancelled','blocked','moderation')` |
| `legal_hold` | boolean | no | false | true while a report on it is `open`, `in_review` or `escalated`, or a contest on its booking is open (maintained by the report, contest and moderation functions; *amended Thu 17 Dec 2026, B42 follow-up*: a contest sets it in `private.open_dispute` and releases it only when no report names the thread). *Amended Fri 25 Dec 2026 (B40):* closing a report leaves the flag set; the retention job ignores it once no contest is open, every report on the thread is closed and `chat.purge_after_trip` days have passed since the last close |
| `last_message_at` | timestamptz | yes | null | |
| `driver_read_at`, `passenger_read_at` | timestamptz | yes | null | unread badges |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (booking_id)`; `(driver_id, last_message_at desc)`; `(passenger_id, last_message_at desc)`; `(driver_id, passenger_id)` and `(passenger_id, driver_id)` (ride context); `(purge_after) where not legal_hold`.
- **RLS:** SELECT when `private.rls_conversation_member(id)` (one of the two members, and the other is not in my block set: a block hides the thread from both). Moderators never read this table (a report carries an evidence snapshot; the full thread is reachable only through `admin_get_report_conversation`, with a reason, audited, section 06). No DML (the accept functions open it; `mark_conversation_read`).
```sql
create policy conversations_select on public.conversations for select to authenticated using (
  private.rls_conversation_member(id));
```
- **Grants:** `select` on all columns.
- **Retention:** deleted with its messages at `purge_after` unless `legal_hold`; a held thread is deleted 30 days after its last report closes.
- **Inventory:** coordination · **P** · the two members · membership.
- *As built Wed 9 Dec 2026 (B35 part 1a; decisions log):* the table also has `updated_at` (default now(), `touch_updated_at`; 02 §1's rule) and `conversations_window_chk check (read_only_at <= purge_after)`. No function inserts it: an AFTER INSERT trigger on `bookings` (`private.open_conversation`, for a `confirmed` row) opens the thread with `read_only_at = window_end_at + chat.read_only_after_trip` and `purge_after = window_end_at + chat.purge_after_trip` (the booking's window end, §10.1's trip end, until B38 re-fixes both at arrival), and an AFTER UPDATE OF status trigger (`private.close_conversation_on_cancel`) sets `read_only_at = least(read_only_at, cancelled_at + chat.read_only_after_cancel)` and `closed_reason = coalesce(closed_reason, 'booking_cancelled')`. *As built Wed 23 Dec 2026 (B43 part 7b):* `private.follow_trip_window` re-fixes both dates when the trip's `window_end_at` changes.

*As built Sat 26 Dec 2026 (B92 part 1, database only; 20261225357300):* `conversations` has `kind` (`direct` default, `trip_group`) and `topic_key`; `booking_id` is nullable; `conversations_shape_chk` ties the shape to the kind. A `trip_group` row has no `booking_id`, `passenger_id`, **`driver_id`** or read markers, so everything that finds a thread by a person or a booking passes it by; one per trip. `public.conversation_members` (`conversation_id`, `member_id`, `joined_at`, `left_at`, `read_at`) is its roster, the driver included: a member reads the current rows, never a blocked pair's (`private.rls_conversation_roster`), no client DML. The trigger `bookings_sync_group` keeps it (seats `confirmed`, `boarded`, `completed`, or `disputed` from one of those); only a booking turning `confirmed` with `features.group_chat` on opens a group; a loss, or a deleted row, rotates `topic_key`, the group's Realtime topic (`conversation:<topic_key>`). No group message is sent or readable until part 2.

*As built Sun 27 Dec 2026 (B92 part 2; 20261225359000), replacing the last sentence above:* a current member reads a group line from their newest `joined_at`, never across a block (`private.group_message_shown`, in the RPCs and `messages_select`), with the flag on. `message.created` `{message_id}` goes to `conversation:<topic_key>`; a new key sends `roster_changed` `{conversation_id}` to each remaining member's `user:` topic. A group row has no `last_message_at`. The retention job keeps a group while a contest of any booking on its trip is open.

*As built Sun 27 Dec 2026 (B92 part 2b; 20261225362900):* `create_report` takes a group line its caller could read when it was sent (the flag on): their roster row's `joined_at` is no later than it, `left_at` is null or no earlier, and no block of the pair that still stands had been made then, and the group is not past its purge date (`private.group_line_reportable`; an unblock makes the lines sent under it reportable), so a later block, removal or cancel never stops a report; any other line is `not_found`. A new join overwrites `joined_at`, so the lines of an earlier stay cannot be reported. `left_at` is now the clock time under the group's lock. `reports.conversation_id` is the group, `booking_id` is null and the group gets `legal_hold`. The snapshot is the line and, with the reporter's yes, at most 10 lines before and 10 after that pass the same rule. `private.report_thread_attached` is never true for a `trip_group`: `has_conversation` is false, `admin_get_report_conversation` answers `conversation_not_attached`, and `admin_remove_message` acts on the snapshot's lines only.

#### 6.5.2 `messages` (public, Core)
**Purpose:** chat messages: text or a quick reply ("I'm at the pickup", "5 min late"); no photos (APP-CONCEPT §2).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `conversation_id` | uuid | no | — | FK → `conversations(id)` (cascade) |
| `sender_id` | uuid | yes | — | FK → `profiles(id)` (**cascade**: a deleted member's messages go, the other side sees "message deleted"; report snapshots keep their copy) |
| `kind` | message_kind | no | — | CHECK `(kind = 'system') = (sender_id is null)` |
| `body` | text | no | — | `is_clean_text(body, 1000)` (`chat.max_chars`); rendered as plain text only |
| `quick_reply_code` | text | yes | null | CHECK `(kind = 'quick_reply') = (quick_reply_code is not null)`; `in ('at_pickup','running_5_late','running_10_late','cant_find_you','on_my_way','boarded')` |
| `client_msg_id` | uuid | yes | null | idempotent send from an offline queue |
| `hidden_at` | timestamptz | yes | null | set by `admin_remove_content`; the body is replaced by `'[removed by a moderator]'`, the original stays only in the report evidence. *As built Wed 23 Dec 2026 (B40):* `admin_remove_message` sets it and keeps the body (the frozen evidence may not hold the message); `messages_select` no longer returns hidden rows |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `(conversation_id, id desc)`; `unique (conversation_id, sender_id, client_msg_id) where client_msg_id is not null`; `(sender_id, created_at desc)` (rate limit `chat.max_per_minute`).
- **RLS:** SELECT when `private.rls_conversation_member(conversation_id)` and the message is not removed (`hidden_at is null`, B40). No DML (`send_message` checks membership, `now() < read_only_at`, `closed_reason is null` (*as built, B35 part 2a: not closed by a block or moderation; a cancellation's thread stays writable until its `read_only_at`*), no block, the rate limit and the community-rules filter, section 08 §9.4; then it broadcasts `{"message_id": …}` on `conversation:<id>`, so no message text sits in `realtime.messages`).
```sql
create policy messages_select on public.messages for select to authenticated using (
  hidden_at is null and private.rls_conversation_member(conversation_id)); -- hidden_at: B40, Wed 23 Dec 2026
```
- **Grants:** `select` on all columns.
- **Retention:** with the conversation. **Inventory:** exchange history (brief: sensitive "historique des échanges") · **P** · the two members; moderators only through a report · membership.

### 6.6 Notifications

#### 6.6.1 `notifications` (public, P1)
**Purpose:** the in-app inbox, the source of truth for every trip event; push is best effort on top (APP-CONCEPT §2). *(Amended Mon 16 Nov 2026, issue #100, the student's decision: Realtime's `notification.created` is a hint that a cold tenant can lose, so the app refetches the inbox on the first `SUBSCRIBED` of its `user:` channel as well as after a reconnect; a hint sent after that `SUBSCRIBED` and before Realtime's replication slot exists can still be lost, and its row shows at the next gap-fill, 05 §8.)*

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK (*amended Fri 13 Nov 2026, B13a: was bigint identity; a uuid, as 02 §1.1 gives entity ids and as B12's `notification.created` carries it, §7.2*) |
| `user_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `type` | text | no | — | `type ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'`; a code of section 03's member catalogue or section 06's staff catalogue (e.g. `request.created`, `trip.edited`, `reminder.t60`, `moderation.warned`, `staff.report_new`) |
| `ctx` | jsonb | no | `'{}'` | `private.params_ok(ctx)`: ids, names, times, amounts for the i18n text; never a coordinate or a message body (the in-app text may name people because only the recipient reads it, section 03 §1.7) |
| `deep_link` | text | yes | null | `deep_link ~ '^cousj(-staging\|-dev)?://'` (any of the three build schemes, section 01 §7.3; the app accepts only its own; amended Tue 1 Dec 2026) |
| `dedupe_key` | text | yes | null | unique; e.g. `reminder.t60:<booking_id>` |
| `read_at` | timestamptz | yes | null | |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `(user_id, created_at desc)`; `(user_id) where read_at is null` (badge).
- **RLS:** SELECT own rows. No DML (`private.emit`; `mark_notifications_read`).
- **Grants:** `select` on all columns. **Retention:** 90 days. **Inventory:** event history · **P** · the recipient · membership.

#### 6.6.2 `private.notification_outbox` (private, P1)
**Purpose:** the transactional outbox for push, written in the same transaction as the event, sent by `notify-dispatch` (Expo Push), retried by the sweeper (section 03 §3.20; PLAN F5).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `notification_id` | uuid | no | — | FK → `notifications(id)` (cascade) (*amended Fri 13 Nov 2026, B13a: uuid, as `notifications.id`*) |
| `recipient_id` | uuid | no | — | |
| `event_type` | text | no | — | as `notifications.type` |
| `generic_key` | text | no | — | the **generic** lock-screen text key (never a place, a name or a message) |
| `priority` | text | no | `'normal'` | `in ('high','normal','low')`; quiet hours defer `low` |
| `collapse_key` | text | yes | null | e.g. one per conversation until read |
| `dedupe_key` | text | no | — | unique |
| `not_before` | timestamptz | no | now() | |
| `status` | outbox_status | no | `'pending'` | |
| `attempts` | smallint | no | 0 | `dead` after `notify.max_attempts` (6) |
| `next_attempt_at` | timestamptz | no | now() | back-off |
| `claimed_at` | timestamptz | yes | null | `for update skip locked` claim |
| `ticket_ids` | jsonb | no | `'[]'` | Expo tickets, `[{id, token_id}]`: the ticket and the `push_tokens` row it went to, never the token (*B13a*) |
| `last_error` | text | yes | null | ≤ 500 characters, no payload echo |
| `created_at` | timestamptz | no | now() | |
| `sent_at` | timestamptz | yes | null | |
| `bulk` | boolean | no | `false` | the push stands for several events of one bulk operation, so its claim names no trip (*B34*, 03 §3.20) |

- **Indexes:** `(status, next_attempt_at) where status in ('pending','failed')`; `(sent_at) where status = 'sent'`.
- **RLS:** enabled, no policy. **Grants:** none (`svc.outbox_claim(p_batch int)`, `svc.outbox_mark(...)`). **Retention:** `sent`, `dead` and `cancelled` rows deleted after 7 days. **Inventory:** delivery state · **X** · system only · membership.

#### 6.6.3 `push_tokens` (public, P1)
**Purpose:** a device's push token after the member opted in; revoked at logout. Tokens are credentials: **never readable by clients** (section 08 §6.3).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `user_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `token` | text | no | — | unique; `char_length(token) <= 255` |
| `provider` | push_provider | no | `'expo'` | |
| `platform` | device_platform | no | — | |
| `app_version` | text | no | — | `~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}$'` |
| `created_at`, `last_seen_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (token)` (a device that signs into another account moves the token); `(user_id)`.
- **RLS:** enabled, **no policy** (write-only through `register_push_token` / `unregister_push_token`; the dispatcher reads through `svc`). **Grants:** none.
- **Retention:** the row is deleted at logout, at account deletion, on a `DeviceNotRegistered` receipt, or after 90 days unseen. **Inventory:** push delivery · **X** · system only · consent (OS permission + `notifications` consent).

### 6.7 Safety and moderation

#### 6.7.1 `blocks` (public, Core)
**Purpose:** "blocked users never see each other" (APP-CONCEPT §2).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `blocker_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `blocked_id` | uuid | no | — | FK → `profiles(id)` (cascade); CHECK `blocker_id <> blocked_id` |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** PK `(blocker_id, blocked_id)`; `(blocked_id, blocker_id)`.
- **RLS:** SELECT only as the blocker (the blocked member never learns it). No DML (`block_user` allows a block only against someone met in a ride context or a search result, section 08 §6.6; its effects are section 03 DL-9; `unblock_user` restores visibility only).
```sql
create policy blocks_select on public.blocks for select to authenticated using (
  blocker_id = (select auth.uid()));
```
- **Grants:** `select` on all columns. **Retention:** until unblocked or account deletion. **Inventory:** safety · **S** · the blocker · membership.

#### 6.7.2 `reports` (public, Core)
**Purpose:** a report on a member, a trip, a message or a rating, with a server-built evidence snapshot that survives chat purging.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `reporter_id` | uuid | yes | — | FK → `profiles(id)` (set null) |
| `target_kind` | text | no | — | `in ('member','trip','message','rating')` |
| `target_user_id` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `trip_id` | uuid | yes | null | FK → `trips(id)` (set null) |
| `booking_id` | uuid | yes | null | FK → `bookings(id)` (set null) |
| `conversation_id` | uuid | yes | null | FK → `conversations(id)` (set null) |
| `message_id` | bigint | yes | null | FK → `messages(id)` (set null) |
| `category` | report_category | no | — | |
| `source` | report_source | no | — | where in the app it was filed |
| `note` | text | yes | null | `is_clean_text(note, 2000)` |
| `evidence` | jsonb | no | `'{}'` | built by `create_report` in **schema v1 of section 06 §9.3** (target card, trip summary with *role* labels for stops, the last ≤ 50 messages with `sender` = target / reporter / other, the request note, the photo path, the rating); no address, no coordinate; CHECK `(evidence->>'schema')::int = 1 and pg_column_size(evidence) < 262144` |
| `status` | report_status | no | `'open'` | |
| `assigned_to` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `resolution_reason` | text | yes | null | internal; `is_clean_text(resolution_reason, 500)` |
| `closed_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `created_at`, `updated_at` | timestamptz | no | now() | |
| `closed_at` | timestamptz | yes | null | CHECK `(status in ('actioned','dismissed')) = (closed_at is not null)` |

- **Keys/indexes:** `(status, created_at) where status in ('open','in_review','escalated')` (queue); `(target_user_id, created_at desc)`; `(reporter_id, created_at desc)` (`limits.reports_per_day`); `(conversation_id) where status in ('open','in_review','escalated')` (legal hold).
- **RLS:** SELECT as the reporter, status columns only (grants); the reported member never sees the report or the reporter. Staff use `admin_list_reports`, `admin_get_report` (audit `report.view`) and, with a reason, `admin_get_report_conversation` (audit `report.conversation_view`). No DML (`create_report`, `admin_assign_report`, `admin_dismiss_report`, `admin_escalate_report`, `admin_reopen_report`, `admin_apply_sanction`).
```sql
create policy reports_select on public.reports for select to authenticated using (
  reporter_id = (select auth.uid()));
```
- **Grants:** `select (id, reporter_id, target_kind, category, source, status, created_at, closed_at)`.
- **Retention:** deleted 12 months after `closed_at` (evidence with it); `open`, `in_review` and `escalated` reports are never purged. **Inventory:** safety, moderation · **S** · the reporter (status only), staff through audited RPCs · membership (USJ's duty of care).

#### 6.7.3 `moderation_actions` (public, Core, append-only)
**Purpose:** every staff decision: warn → suspend (7 or 30 days) → ban, always a human decision with a reason and an audit record (APP-CONCEPT §2). Warn and suspend: moderator; ban, and any action on a staff member: admin (section 03 DL-10). A lift is a **new row** (`action = 'lift'`), so the table stays append-only.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `target_user_id` | uuid | yes | — | **no FK** (append-only); null only for `security_cancel` of a trip |
| `moderator_id` | uuid | no | — | **no FK** |
| `action` | moderation_action_kind | no | — | |
| `suspend_days` | smallint | yes | null | CHECK `(action = 'suspend') = (suspend_days is not null)`, `suspend_days in (7, 30)` |
| `starts_at` | timestamptz | no | now() | |
| `ends_at` | timestamptz | yes | null | `starts_at + suspend_days` for `suspend`; null for `warn` and `ban` |
| `lifts_action_id` | uuid | yes | null | CHECK `(action = 'lift') = (lifts_action_id is not null)` |
| `content_kind` | text | yes | null | `in ('profile_photo','message')` for `remove_content` |
| `content_ref` | text | yes | null | the object path or message id removed |
| `trip_id` | uuid | yes | null | for `security_cancel` (no FK) |
| `report_ids` | uuid[] | no | `'{}'` | the reports this decision closes (no FK: a report can be purged first) |
| `reason` | text | no | — | internal; `is_clean_text(reason, 500)` and ≥ 10 characters (section 06 R-3) |
| `user_message` | text | yes | null | `is_clean_text(user_message, 300)`: what the member is told |
| `client_request_id` | uuid | yes | null | idempotent console retries |
| `created_at` | timestamptz | no | now() | |
| `reason_code` | text | yes | null | the reason category shown to the member (05 M09, S0-82): `unsafe_driving`, `harassment`, `false_information`, `repeated_no_shows`, `other` (shown as "broke the community rules"); only on `suspend` and `ban`; picked by the moderator, never copied or pre-filled from a report; null on older rows, and the page then shows none; also in the member's data export (08 §20.10) |

- **Keys/indexes:** `(target_user_id, created_at desc)`; `unique (moderator_id, client_request_id) where client_request_id is not null`.
- **Status rule:** `profile_private.account_status` is the most severe **unlifted** action (ban > the suspension with the latest `ends_at` > active); `admin_apply_sanction` and `admin_lift_sanction` recompute it in the same transaction; a ban also writes `banned_subjects`, a lifted ban deletes it.
- **RLS:** SELECT the actions against me (section 08 §6.3), **without** `reason` or `moderator_id` (grants; the internal reason is never shown, section 06 R-3). No DML (`admin_apply_sanction`, `admin_lift_sanction`, `admin_remove_content`, `admin_security_cancel`).
```sql
create policy moderation_actions_select on public.moderation_actions for select to authenticated using (
  target_user_id = (select auth.uid()));
```
- **Grants:** `select (id, target_user_id, action, suspend_days, starts_at, ends_at, lifts_action_id, content_kind, user_message, created_at, reason_code)`.
- **Retention:** 12 months after the sanction ends (after creation for `warn`, `remove_content`, `security_cancel`); a ban row is kept while the ban stands. **Inventory:** moderation · **S** · the target (without the internal reason), staff · membership.

### 6.8 Reliability and disputes

#### 6.8.1 `reliability_events` (public, Core; `late_arrival` Core since S0-58, B38c)
**Purpose:** the counts on ride cards: late cancellations, no-shows, late arrivals. Counts only, no automatic penalty (APP-CONCEPT §2).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `user_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `role` | trip_role | no | — | |
| `kind` | reliability_kind | no | — | |
| `trip_id` | uuid | no | — | FK → `trips(id)` (restrict) |
| `booking_id` | uuid | yes | null | FK → `bookings(id)` (restrict); null for trip-level events (a driver's late cancellation or late arrival) |
| `lead_s` | integer | yes | null | late cancel: seconds before departure |
| `minutes_late` | smallint | yes | null | `ceil(trips.late_by_s / 60)`; CHECK `(kind = 'late_arrival') = (minutes_late is not null)` and `minutes_late > 5` (a mark only above 5 min) |
| `reason_text` | text | yes | null | `is_clean_text(reason_text, 140)`: the driver's short reason shown to passengers |
| `status` | reliability_status | no | — | `pending` for no-shows and late arrivals (24 h to contest), `confirmed` at once for late cancellations |
| `contest_until` | timestamptz | yes | null | `created_at + contest.window` (24 h) |
| `resolved_at` | timestamptz | yes | null | |
| `resolved_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique nulls not distinct (kind, user_id, trip_id, booking_id)`; `(user_id, kind, created_at desc) where status = 'confirmed'` (card counts over `reliability.window`, 12 months).
- **Counting rule**: drivers count distinct `trip_id` per kind (three passengers reporting one missed trip = 1 no-show); passengers count rows; only `confirmed` rows count.
- *As built Thu 24 Dec 2026 (B76 part 1):* the rule is `private.reliability_counts(user_id, p_now)`, which no member can call; the caller's own counts come from `get_my_rating_summary()` (X4) and another member's will come inside the read models that show them. There is no `get_reliability_counts` RPC.
- **RLS:** SELECT own rows. Others see only the counts. No DML (cancel, absent, no-show and arrival functions; `admin_resolve_dispute`; the contest-window job).
```sql
create policy reliability_events_select on public.reliability_events for select to authenticated using (
  user_id = (select auth.uid()));
```
- **Grants:** `select` on every column except `resolved_by`.
- **Retention:** 12 months (section 08 §20.7). **Inventory:** trust signal · **M** (as counts) · the subject (rows), ride cards (counts) · membership.

#### 6.8.2 `disputes` (public, Core; `late_arrival` Core since S0-58, `payment` X6; new)
**Purpose:** "either side can contest within 24 h" (no-shows, late-arrival marks, an interrupted trip) and, from X6, a money release. An open dispute freezes the related mark and hold until staff decide (section 03 §3.12; section 06 §9.4).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `subject` | dispute_subject | no | — | |
| `trip_id` | uuid | no | — | FK → `trips(id)` (restrict) |
| `booking_id` | uuid | yes | null | FK → `bookings(id)` (restrict); null for trip-level subjects (`late_arrival`) |
| `reliability_event_id` | bigint | yes | null | FK → `reliability_events(id)` (restrict) |
| `opened_by` | uuid | yes | — | FK → `profiles(id)` (set null); null when the system opened it |
| `opened_role` | dispute_opener | no | — | |
| `against_user_id` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `reason_code` | text | yes | null | `in ('accident_or_emergency','road_closure','police_check','i_was_there','other_side_absent','trip_did_not_happen','dropped_elsewhere','wrong_amount','late_not_measured','app_or_gps_error','other')` (the late-arrival and `payment` reasons of section 03 §3.10 and §3.12 added by the integration pass) |
| `note` | text | yes | null | `is_clean_text(note, 500)` |
| `window_ends_at` | timestamptz | no | — | the contested event's `received_at` + `contest.window` (24 h); later openings are refused |
| `status` | dispute_status | no | `'open'` | |
| `decision` | dispute_decision | yes | null | CHECK `(status = 'decided') = (decision is not null)` |
| `decision_detail` | jsonb | no | `'{}'` | amounts for `split` (X6: `{"driver_minor": …}`, at most the hold) |
| `resolved_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `resolved_at` | timestamptz | yes | null | CHECK `(status = 'decided') = (resolved_at is not null)` |
| `resolution_reason` | text | yes | null | internal, required by `admin_resolve_dispute` |
| `opened_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (booking_id) where status = 'open'` (one open dispute per booking, section 03); `unique (trip_id, subject) where status = 'open' and booking_id is null`; `(status, opened_at) where status = 'open'` (console queue); `(opened_by)`, `(against_user_id)`.
- **RLS:** SELECT for the opener, the member it is against, the booking's passenger and driver, and (trip-level disputes other than `late_arrival`) the trip's participants: everyone whose mark or money waits sees "under review". *Amended Tue 22 Dec 2026 (B38c part 4, the student's decision):* a `late_arrival` contest carries the driver's reason and free text, so it is read by the driver (the opener) and by staff only; the trip's passengers read no row of it. They still see that the driver's mark is contested and its result through `get_trip_wrap_up` (`late.mark_status`), which holds no text. The member's data export follows the policy (a passenger's export holds no late-arrival contest).
```sql
create policy disputes_select on public.disputes for select to authenticated using (
  opened_by = (select auth.uid()) or against_user_id = (select auth.uid())
  or exists (select 1 from public.bookings b
             where b.id = disputes.booking_id
               and ((select auth.uid()) in (b.passenger_id, b.driver_id)))
  or (booking_id is null and subject <> 'late_arrival' and private.rls_trip_participant(trip_id)));
```
- **Grants:** `select` on every column except `resolved_by` and `resolution_reason`. No DML (`open_contest`, `withdraw_contest`, `admin_resolve_dispute`, the system paths of section 03 BK-13).
- **Retention:** 12 months after `resolved_at` (section 08 §20.4). **Inventory:** fairness of marks and money · **S** · the parties, staff · membership.

### 6.9 Ratings (X4)

#### 6.9.1 `ratings` (public, X4)
**Purpose:** 1–5 stars plus positive tags, double-blind: revealed once both sides have rated (a one-sided rating stays hidden when the 7-day window closes; section 03, no job needed); the average shows after 3 revealed ratings; 1–2 stars offers a private report (APP-CONCEPT §2).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `booking_id` | uuid | no | — | FK → `bookings(id)` (restrict) |
| `trip_id` | uuid | no | — | FK → `trips(id)` (restrict) |
| `rater_id` | uuid | yes | — | FK → `profiles(id)` (set null) |
| `ratee_id` | uuid | yes | — | FK → `profiles(id)` (set null); CHECK `rater_id <> ratee_id` |
| `ratee_role` | trip_role | no | — | the rated person's role |
| `stars` | smallint | no | — | `between 1 and 5` |
| `tags` | rating_tag[] | no | `'{}'` | CHECK `ratee_role = 'driver' or tags <@ array['punctual','friendly']::public.rating_tag[]` (`safe_driving` and `clean_car` describe a driver) |
| `window_closes_at` | timestamptz | no | — | the booking's arrival + `ratings.window` (7 days) |
| `revealed_at` | timestamptz | yes | null | set when the counterpart rates within the window |
| `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (booking_id, rater_id)`; `(ratee_id) where revealed_at is not null` (average); `(window_closes_at) where revealed_at is null`.
- **RLS:** no member reads a single rating, neither the one they gave nor one about them (the student, Sun 27 Dec
  2026): no policy, no grant. A member reads their own summary with `get_my_rating_summary()`; others see the grouped average (03 §3.14) on the person card (`get_person_card`), a search row's driver and a pending request's other member (B76). The aggregate is kept in `profile_private.rating_avg/rating_count`. No DML (`submit_rating`: a booking in `completed`, within the window, once). The member's own average and tags are the
  grouped ones others see; the count is live. The data export still lists the ratings the member gave (08 §20.10).
- **Grants:** none.
*As built Thu 24 Dec 2026 (B75; decisions log):* `booking_id` and `trip_id` are nullable; 12 months after the ride `job_pseudonymise_history` nulls them and `rater_id` and sets the three times to the epoch, and the stars stay with the ratee. That replaces, after 12 months, the retention line below.
*As built Sun 27 Dec 2026 (B75; decisions log):* the data export gives the number of ratings received, and their average only from `ratings.min_for_average` on, so a member's first rating cannot be read from it.
- **Retention:** while both accounts exist; a deleted rater's link is set null and the aggregate stays (section 08 §20.4). **Inventory:** trust · **M** (aggregate) · no member (rows); the ratee (own totals); ride cards (aggregate) · membership.

### 6.10 Live location and the trip-day timeline

#### 6.10.1 `live_sessions` (public, Core, B38a; amended Thu 8 Oct 2026, S0-58)
**Purpose:** metadata of one live-location share (start, stop, reason). Since S0-58 the share is part of every trip, from the driver's Start trip tap to the end of the trip (section 03 §3.16). **Positions are never stored**: they travel only as client Realtime Broadcast on the private topic `live:<id>`, which is not persisted [V, research 09 §3.1].

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK; the unguessable topic suffix |
| `trip_id` | uuid | no | — | FK → `trips(id)` (cascade) |
| `driver_id` | uuid | yes | — | FK → `profiles(id)` (set null) |
| `consent_version` | text | no | — | the `live_location` text the driver accepted (`live_location@v2` or later since S0-58) |
| `started_at` | timestamptz | no | now() | after the driver's `start_trip` (allowed from departure − 15 min) |
| `expires_at` | timestamptz | no | — | `least(coalesce(latest_arrival_at, planned_arrival_at) + 30 min, started_at + 2 h)` (research 09 §3.4) |
| `ended_at` | timestamptz | yes | null | |
| `end_reason` | live_end_reason | yes | null | CHECK `(ended_at is null) = (end_reason is null)` |

- **Keys/indexes:** `unique (trip_id) where ended_at is null` (one active session per trip; a roster change ends it and the driver's app starts a new uuid, research 09 §3.2); `(expires_at) where ended_at is null`.
- **RLS:** SELECT for the driver, and for confirmed or boarded passengers while the session is active, unless a block separates them from the driver (section 08 §6.3; student decision 17 Dec 2026). Staff see sessions only as dispute metadata through `admin_get_dispute`. No DML (`start_live_session`, `stop_live_session`, the trip clock).
```sql
create policy live_sessions_select on public.live_sessions for select to authenticated using (
  private.rls_can_read_live(id));
```
`rls_can_read_live` is true for the session's driver, or when `rls_can_watch_live(id)` holds and `private.is_blocked_between(driver_id, auth.uid())` is false: a block hides the session from the other member, in both directions (student decision 17 Dec 2026). The Realtime `live:` join keeps `rls_can_watch_live` with its own block check (§7.2).
- **Grants:** `select` on all columns. **Retention:** 30 days after the trip ends unless a dispute or report holds it. **Inventory:** proof that sharing started and stopped · **X** · the car · necessary to run the trip the driver offers (S0-58: sharing is a condition to offer rides; the driver's acceptance of `live_location@v2` is recorded in `consents`; section 08 holds the DPIA note).

#### 6.10.2 `arrival_events` (public, Core; the geofence source Core since S0-58, B38c; append-only)
**Purpose:** the append-only trip-day timeline per booking (section 03 §3.9): `at_pickup`, `boarded`, `absent_marked`, `driver_no_show_reported`, `arrived`, `passenger_confirmed`, `auto_closed`, `interrupted`, `contest_opened`, `admin_resolved`. **No coordinate is ever stored**; the device sends only coarse evidence buckets (research 12 §4.2). The table keeps its shared name although it now holds more than arrivals.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `trip_id` | uuid | no | — | FK → `trips(id)` (restrict) |
| `booking_id` | uuid | yes | null | FK → `bookings(id)` (restrict); null = a trip-level event (the arrival at the final stop) |
| `kind` | text | no | — | `in ('at_pickup','boarded','departed','absent_marked','driver_no_show_reported','arrived','passenger_confirmed','auto_closed','interrupted','contest_opened','admin_resolved')` (`departed` is section 04's calibration event) |
| `source` | text | no | — | `in ('driver_tap','geofence','passenger_tap','cron','admin')`; CHECK `(kind = 'auto_closed') = (source = 'cron')` |
| `actor_id` | uuid | yes | null | **no FK**; null for `cron` |
| `client_event_id` | uuid | yes | null | offline replay key |
| `client_ts` | timestamptz | yes | null | device time, not trusted; *as built B38c part 2a:* null when `report_arrival` did not believe it (received more than `arrival.client_ts_trust_s` after the stamp), then `effective_ts` is `received_at` |
| `received_at` | timestamptz | no | now() | contest windows start here |
| `effective_ts` | timestamptz | no | generated | `generated always as (least(coalesce(client_ts, received_at), received_at)) stored` |
| `flags` | arrival_flag[] | no | `'{}'` | |
| `evidence` | jsonb | no | `'{}'` | CHECK `private.arrival_evidence_ok(evidence)` |
| `late_by_s` | integer | yes | null | server-computed for a trip-level to-campus arrival: `effective_ts − latest_arrival_at`, floored at 0 |

`private.arrival_evidence_ok(e)` (immutable) accepts only an object whose keys are in `{dist_bucket, acc_bucket, dwell_s, mocked_seen, teleport_seen, live_share, app_version}`, with `dist_bucket ∈ {le150, le500, le2000, gt2000, unknown}`, `acc_bucket ∈ {le20, le50, le100, gt100, unknown}`, booleans for the three flags, `dwell_s` a whole multiple of 10 in 0–600, and `app_version` matching `^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}$` (research 12 §5.3 with both verification corrections, so no key can carry `"33.8612"`). `kind` and `source` are text with CHECK lists because sections 03 and 04 extend the timeline; the `arrival_source` enum (§4) is used by `trips` and `bookings`.

- **Keys/indexes:** `unique (trip_id, booking_id, client_event_id) nulls not distinct where client_event_id is not null` (one driver tap may write one row per booking plus the trip-level row, all with the same client id); `(trip_id, received_at)`; `(booking_id, received_at)`.
- **RLS:** SELECT for the driver (the whole trip), the booking's passenger (their events) and every passenger of the trip for trip-level events. Staff read the timeline through `admin_get_dispute`. No DML (`signal_at_pickup`, `mark_boarded`, `mark_absent`, `report_driver_no_show`, `report_arrival`, `confirm_arrival`, `interrupt_trip`, `open_contest`, `admin_resolve_dispute`, `job_auto_close`); append-only trigger.
```sql
create policy arrival_events_select on public.arrival_events for select to authenticated using (
  private.rls_trip_driver(trip_id)
  or (booking_id is null and private.rls_trip_passenger(trip_id))
  or exists (select 1 from public.bookings b
             where b.id = arrival_events.booking_id and b.passenger_id = (select auth.uid())));
```
- **Grants:** `select` on all columns.
- **Retention:** 30 days after the trip ends unless a dispute or report holds it (the ledger references holds, not evidence, so purging never breaks the books, research 12 §4.5). **Inventory:** trip-day proof for release and penalties · **X** (buckets, no position) · the car · necessary to run the trip the driver offers (geofence events, S0-58, as §6.10.1) / membership (taps).

### 6.11 Vehicles, pricing data, Impact USJ and settings
Column names in this block follow section 04 (the pricing and impact owner) wherever it named them.

#### 6.11.1 `vehicle_models` (public, X1)
**Purpose:** the trimmed EPA (public domain) + ADEME (Licence Ouverte) consumption seed built by `tools/build_vehicle_models.py`, with year-bounded alias rows and the 7 fallback categories (research 11 §2; section 04 §7.6). **No free-text consumption, ever.**

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity (by default) | PK |
| `slug` | text | no | — | unique, stable across environments (seeds and tests use it), e.g. `ademe-kia-picanto-1.2-at-2017-2023` |
| `make`, `model` | text | no | — | `is_clean_text(…, 60)` |
| `variant` | text | yes | null | engine litres, cylinders, transmission where it changes the figure |
| `model_year_from`, `model_year_to` | smallint | no | — | CHECK `2000 <= model_year_from and model_year_from <= model_year_to and model_year_to <= 2030` |
| `alias_of` | bigint | yes | null | FK → `vehicle_models(id)` (restrict): a Lebanese name pointing at its twin row (Sunny → Versa) |
| `powertrain` | vehicle_powertrain | no | — | |
| `fuel_grade` | fuel_grade | yes | — | CHECK `(powertrain = 'bev') = (fuel_grade is null)` |
| `category` | vehicle_category | no | — | |
| `is_category_default` | boolean | no | false | one row per category = the fallback (7.0 / 7.7 / 8.7 / 9.0 / 11.8 / 13.1 / 5.0 L/100 km; EV 22.5 kWh/100 km) |
| `consumption_source` | consumption_source | no | — | |
| `source_ref` | text | yes | null | EPA id or ADEME row |
| `source_cycle` | text | no | — | `in ('epa_label','wltp','nedc','category')` |
| `source_value` | numeric(7,4) | yes | null | as published |
| `real_world_factor` | numeric(5,3) | no | 1.000 | EPA 1.00, WLTP 1.20, NEDC 1.40 at build time |
| `l_per_100km` | numeric(7,4) | yes | null | real-world; CHECK `(powertrain = 'bev') = (l_per_100km is null)` |
| `kwh_per_100km` | numeric(7,4) | yes | null | real-world; CHECK `(powertrain = 'bev') = (kwh_per_100km is not null)` |
| `co2_g_per_km` | smallint | yes | null | `l_per_100km × 23.48` (petrol) or × 26.89 (diesel); null for EVs (research 11 §4) |
| `dataset_version` | text | no | — | e.g. `epa-2026-09-18+ademe-2026-09-21` |
| `licence_note` | text | no | — | for the credits screen |
| `active` | boolean | no | true | |

- **Indexes:** GIN trigram on `private.search_key(make, model)`; `(make, model, model_year_from)`; `unique (category) where is_category_default`; `(alias_of)`.
- **RLS:** SELECT active rows. No DML (seeded by migration; alias maintenance by admin RPC). `search_vehicle_models(p_q, p_year)` uses the trigram index. **Grants:** `select` on all columns. **Retention / inventory:** reference · **R**.

#### 6.11.2 `vehicles` (public, X1)
**Purpose:** a driver's car: model, year, colour, plate (APP-CONCEPT extra 1). No car photo in v1 (section 01 §11).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `owner_id` | uuid | no | — | FK → `profiles(id)` (cascade) |
| `vehicle_model_id` | bigint | no | — | FK → `vehicle_models(id)` (restrict) |
| `model_year` | smallint | no | — | within the model's year range (RPC) |
| `colour` | text | no | — | `in ('white','black','silver','grey','blue','red','green','beige','brown','yellow','orange','other')` (i18n keys) |
| `plate` | text | no | — | `plate ~ '^[A-Z][0-9]{1,6}$'`, stored without the space (X1-1; one letter + up to 6 digits, research 05 §8.1); seeds use the sentinel letter `X` |
| `plate_hint` | text | no | generated | `generated always as (private.plate_hint(plate)) stored`, e.g. `•• 23` |
| `seats_max` | smallint | no | 4 | `between 1 and 4` |
| `declared_l_per_100km` | numeric(7,4) | yes | null | lower than the model's figure only (RPC) |
| `review_status` | vehicle_review_status | no | `'not_required'` | **X3**: `pending` for category fallbacks, `large_suv`/`pickup`, > 12 L/100 km or a category that contradicts the model; priced at `least(model figure, pricing_settings.review_default_l_per_100km)` meanwhile |
| `review_reasons` | text[] | no | `'{}'` | **X3** |
| `reviewed_by` | uuid | yes | null | **X3**; FK → `profiles(id)` (set null) |
| `reviewed_at` | timestamptz | yes | null | **X3** |
| `is_default` | boolean | no | false | |
| `archived_at` | timestamptz | yes | null | |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (owner_id) where is_default and archived_at is null`; `(owner_id)`; `(review_status) where review_status = 'pending'`; `(plate) where archived_at is null` (a duplicate-plate review flag, not unique: two members may share a family car).
- **RLS:** SELECT for the owner and for members in the owner's ride context (section 08 §6.3). The **plate column is not granted** (section 08 AZ-10): `get_trip_vehicle(trip_id)` returns it in full from the caller's booking's confirmation to trip end + 1 h, and before that no plate at all (X1-2). No DML (`upsert_vehicle`, `delete_vehicle` archives, `admin_decide_vehicle_review`).
```sql
create policy vehicles_select on public.vehicles for select to authenticated using (
  owner_id = (select auth.uid()) or (archived_at is null and private.rls_in_ride_context(owner_id)));
```
- **Grants:** `select (id, owner_id, vehicle_model_id, model_year, colour)` (X1-2, as built B57 part 1); the owner reads `plate` (and, from X3, `declared_l_per_100km`) through `list_my_vehicles()`.
- **Keys to a car:** `trips.vehicle_id` and `trip_series.vehicle_id` each have a partial index, for the set null.
- **Retention:** archived vehicles deleted 12 months after `archived_at` (trips keep `vehicle_id = null`). **Inventory:** recognition at pickup, consumption for pricing · **M** (model, colour, plate hint) + **P** (full plate) · the owner; ride context; the plate to the car only · membership.

*Amended Sat 26 Dec 2026 (B68, `x3-pricing-impact.md` §8 Q5, the PC manager for the student):* `declared_l_per_100km` is cut: the column is never added and no member types a consumption. §6.3.4's `bookings` gains `price_counted boolean not null default false` with B70, and §6.3.3's `trips` gains `settle_l_per_100km`, `settle_kwh_per_100km` and `settle_pending_review`, not granted (§3.3 of that file).
- *Amended Tue 15 Dec 2026 (B56, the X1 design pass, `docs/design/review-log.md` X1-1 to X1-7):* the plate is stored normalised (`^[A-Z][0-9]{1,6}$`, the RPC strips spaces) and masked as "•• " and the last two digits; before confirmation others see model and colour only; the client grant narrows to `id, owner_id, vehicle_model_id, model_year, colour`, and the policy hides archived cars from non-owners; at most three active cars (`limit_reached`); `seats_max` counts passenger seats and keeps its default (no seat field on M47); a category fallback points at that category's default `vehicle_models` row. `search_trips` returns `has_photo` for the driver and no car (X1-11).

#### 6.11.3 `fuel_prices` (public, X3, status-only updates)
**Purpose:** the official 95/98/diesel price per 20 L, read from IPT, cross-checked, approved by an admin (research 11 §1.6; section 04 §7.7.1).

*Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md`):* a passing table is approved automatically (S0-139); one past the jump bound is stored `pending`; `(grade, effective_on, source)` stays unique except for `source = 'admin'`, which may be revised.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `grade` | fuel_grade | no | — | |
| `price_lbp_per_20l` | bigint | no | — | `between 500000 and 10000000` (hard check) |
| `price_lbp_per_l` | bigint | no | generated | `generated always as (price_lbp_per_20l / 20) stored` |
| `effective_on` | date | no | — | Asia/Beirut, effective from 00:00 |
| `decision_no` | text | yes | null | the Ministry decision number |
| `source` | price_source | no | — | |
| `source_url` | text | no | — | |
| `raw_sha256` | text | no | — | `~ '^[0-9a-f]{64}$'` |
| `cross_checks` | jsonb | no | `'[]'` | `[{source, url, value_lbp_per_20l, fetched_at, agrees}]` |
| `notes` | text[] | no | `'{}'` | soft-check results (`delta_gt_5pct`, `single_source`, …) |
| `status` | price_status | no | `'pending'` | |
| `decided_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `decided_at` | timestamptz | yes | null | |
| `reason` | text | yes | null | required to reject or enter manually |
| `fetched_at`, `created_at` | timestamptz | no | now() | |

- **Keys/indexes:** `unique (grade, effective_on, source)`; `unique (grade, effective_on) where status = 'approved'`; `(grade, status, effective_on desc)`.
- **Mutation guard:** a trigger allows `UPDATE` of `status`, `decided_by`, `decided_at`, `reason` only (`pending → approved | rejected`, `approved → superseded`); no `DELETE`.
- **RLS:** SELECT `approved` and `superseded` rows ("How is this calculated?" shows the table's date and source). Admins read pending rows through `admin_list_fuel_prices`. No DML (`svc.ingest_fuel_price`, `admin_approve_fuel_price`, `admin_reject_fuel_price`, `admin_enter_fuel_price`).
```sql
create policy fuel_prices_select on public.fuel_prices for select to authenticated using (
  status in ('approved','superseded'));
```
- **Grants:** `select` on every column except `decided_by` and `reason`. **Retention:** indefinite (bookings and receipts reference it). **Inventory:** reference · **R**.
- *As built Thu 24 Dec 2026 (B69 part 1; decisions log), for this table and the two below:* one trigger, `private.price_status_only()`, holds the mutation guard and the three edges of §9 (not `private.check_transition`); `source_url` must be https; a rejected or manual fuel row needs its `reason`, and a decided one its `decided_at`. The electricity tariff and the exchange rate of section 04 §7.7 are seeded; the fuel table of 25 Sep 2026 is not yet, since no copy of the page exists to hash for `raw_sha256`. *B69 part 3:* a fetched row is approved or rejected as it is written (S0-139; `svc.ingest_fuel_price`, `svc.fuel_fetch_failed`); which refused tables have rows is in section 04 §7.7.1.

#### 6.11.4 `electricity_prices` (public, X3, status-only updates)
**Purpose:** the admin-set electricity price for EVs; default the monthly official private-generator tariff (APP-CONCEPT §2; section 04 §7.7.3).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `tier` | electricity_tier | no | — | `urban_below_700m`, `rural_above_700m` |
| `period_month` | date | no | — | first day of the month (CHECK `extract(day from period_month) = 1`) |
| `price_lbp_per_kwh` | bigint | no | — | `between 1000 and 500000` |
| `source_url` | text | no | — | |
| `status` | price_status | no | `'approved'` | an admin entry with its source is approved on entry; the next month supersedes it |
| `decided_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `reason` | text | no | — | `is_clean_text(reason, 500)` |
| `created_at` | timestamptz | no | now() | |

- **Keys:** `unique (tier, period_month) where status = 'approved'`. **RLS / guard / grants / retention:** as `fuel_prices` (`admin_set_electricity_price`). **Inventory:** reference · **R**.

#### 6.11.5 `fx_rates` (public, X3, status-only updates, new)
**Purpose:** the LBP per US$ reference rate (BDL's official rate, admin-set with date and source; never an aggregator's USD figure, PLAN F28).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `rate_lbp_per_usd` | numeric(12,2) | no | — | `between 1000 and 1000000` |
| `effective_on` | date | no | — | |
| `source_url` | text | no | — | |
| `status` | price_status | no | `'pending'` | |
| `decided_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `reason` | text | yes | null | |
| `created_at` | timestamptz | no | now() | |

- **Keys:** `unique (effective_on) where status = 'approved'`. **RLS / guard / grants / retention:** as `fuel_prices` (`admin_set_fx_rate`). **Inventory:** reference · **R**.

#### 6.11.6 `pricing_settings` (public, X3, append-only, versioned)
**Purpose:** the price rules as data: driver weight 0.5, minimum US$1.00 per paid seat, rounding down to US$0.05, rush-hour windows and factor 1.14, lab-to-real factors, the legal-cap coefficient, the Impact USJ constants (APP-CONCEPT §2; section 04 §7.7.4).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `version` | integer | no | identity | PK; the version in force = the highest `version` with `effective_from <= now()` |
| `effective_from` | timestamptz | no | now() | |
| `driver_weight` | numeric(3,2) | no | 0.50 | `between 0 and 1` |
| `min_seat_minor` | bigint | no | 100 | `>= 0` |
| `rounding_step_minor` | bigint | no | 5 | `in (1, 5, 10)`; always down |
| `peak_factor` | numeric(5,3) | no | 1.140 | `between 1 and 2` |
| `peak_windows` | jsonb | no | Mon–Fri 06:30–09:30 and 15:30–19:00 | CHECK `jsonb_typeof(peak_windows) = 'array'`; `private.peak_windows_ok()` |
| `peak_region` | geography(Polygon,4326) | yes | null | null = everywhere. Campus update, 2 Oct 2026: v1 trips now also reach Tripoli (CLN), Saida (CLS) and Zahlé (CZB, CZB-TAA), so "every v1 trip is in Greater Beirut, Metn or Kesrouan" no longer holds; section 04 §7.1 answers DQ-8: version 1 is seeded with the Greater Beirut polygon |
| `rw_factor_epa`, `rw_factor_wltp`, `rw_factor_nedc` | numeric(5,3) | no | 1.000 / 1.200 / 1.400 | `between 1 and 3` |
| `review_default_l_per_100km` | numeric(7,4) | no | 7.7000 | ceiling for a car pending review |
| `full_cost_usd_per_km` | numeric(6,4) | no | — | the legal ceiling coefficient; seeded **0.4616** by section 04 D4-13 |
| `full_cost_source` | text | no | — | the source text (section 04: French barème BOI-BAREME-000001, 3 CV band, at the ECB rate of 25 Sep 2026) |
| `fuel_grade_default` | fuel_grade | no | `'ron95'` | |
| `electricity_tier_default` | electricity_tier | no | `'urban_below_700m'` | |
| `frozen_fuel_price_id` | bigint | yes | null | the console's "Freeze prices" switch: FK → `fuel_prices(id)` |
| `counterfactual_l_per_100km` | numeric(7,4) | no | 8.0000 | Impact USJ default car (≈ 188 g CO₂/km) |
| `co2_kg_per_l_petrol`, `co2_kg_per_l_diesel` | numeric(5,3) | no | 2.348 / 2.689 | EPA [V, research 11 §4] |
| `created_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `reason` | text | no | — | `is_clean_text(reason, 500)` |
| `created_at` | timestamptz | no | now() | |

- **RLS:** SELECT all rows. No DML (`admin_publish_pricing_settings`, admin, a new version each time; append-only trigger).
- **Grants:** `select` on every column **except** `full_cost_usd_per_km` and `full_cost_source` (the "hidden cap", APP-CONCEPT §2) and `created_by` and `reason` (who wrote a version and why are for the console only, decided Thu 24 Dec 2026); admins read the four through `admin_get_pricing_settings`.
- **Retention / inventory:** indefinite · **R**.
- *As built Thu 24 Dec 2026 (B69 part 2; decisions log):* version 1 is seeded with section 04 §7.7.4's values and section 04 §7.1's `peak_region` (lng 35.44–35.75, lat 33.75–34.07); the column's default stays null. A window is `{days, start, end}` (ISO days, `HH:MM`, Beirut time). The five columns without a bound above must be over 0 and not NaN, and `full_cost_source` is clean text of at most 500 characters. `private.pricing_settings_append_only()` refuses every change except `created_by` becoming null, which its foreign key needs. The seeded reason does not state the hidden cap. The bucket `fuel-snapshots` exists (section 01 §11). A `peak_region` is null or not empty, valid and covered by a box around Lebanon (lng 34.9–36.8, lat 32.9–34.8; `pricing_settings_peak_region_chk`).

#### 6.11.7 `impact_records` (public, X3, new; section 04)
**Purpose:** the Impact USJ figures, frozen once per completed booking at TR-8, so the dashboard never shifts when datasets change (section 04 §8.1).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `booking_id` | uuid | no | — | PK; FK → `bookings(id)` (restrict) |
| `trip_id` | uuid | no | — | FK → `trips(id)` (restrict) |
| `campus_id` | uuid | no | — | FK → `campuses(id)` (restrict) |
| `occurred_on` | date | no | — | local date |
| `on_board_m`, `direct_m`, `detour_share_m` | integer | no | — | `>= 0` |
| `s_p` | numeric(3,2) | no | — | `in (0, 0.5, 1)` |
| `l_cf_per_100km` | numeric(7,4) | yes | null | null = EV-owning passenger (no CO₂ claim) |
| `k` | numeric(5,3) | no | — | peak factor applied |
| `litres_avoided_ml`, `co2_avoided_g` | integer | no | — | may be 0, never negative |
| `money_saved_minor` | bigint | no | — | `>= 0` |
| `method_version` | text | no | — | |
| `created_at` | timestamptz | no | now() | |

- **Indexes:** `(campus_id, occurred_on)`. **RLS:** SELECT when the booking's passenger is me (my own figure). Aggregates come from `get_impact_summary()` (member) and `admin_stats()` (console), definer functions over the private view `private.impact_totals` (faculty breakdowns only for groups of ≥ 5 members, section 04 §8.1; since faculty is optional, S0-20, they count only members who set one; per-campus totals come from `impact_records.campus_id`). No DML (`private.job_complete_trips`). **Grants:** `select` on all columns. **Retention:** kept (no personal data once the booking is pseudonymised at 12 months). **Inventory:** Impact USJ · **P** (own), aggregate · membership.
- **As built (B72, Thu 24 Dec 2026), a correction the student decided on 24 Dec 2026 ("the small table with only a semester and a day, no member"):** USJ's totals of `get_impact_summary()` come from `impact_records` up to the last published day, kept in **`private.impact_steps`**: `semester date` (1 September or 1 February), `closed_through date` (a Beirut day), primary key both, and no other field. `private.job_close_impact_steps(p_now)` (03 §6 `impact-steps`, nightly) closes a day once it is over and, in the records frozen since the last closed day (the step), every member who drove one of those trips or has a booking on one, in any status, the `cancelled_*` ones too (a seat cancelled later read the trip's stops and leg distances while it was confirmed, §5.3), still has at least 5 different non-deleted passengers on trips they were no part of; so the smallest step holds 6 passengers, and a step whose records are all on one driver's trips never closes. *Amended Thu 24 Dec 2026 (decisions log, B72-5): the first rule, 5 different passengers in the step, let anyone in a full car of four take their car off the step and read a fifth person's ride; the second left cancelled seats out, so someone who had cancelled could take two cars' rides off a step.* Accepted: a member who deletes their account and joins again is a new member to the rule, though they may remember what they read on old trips. Never published, an undercount that is safe: the records of the last open step, and those a semester change overtakes (a ride of one semester not yet in a closed step when the next starts). A live sum could be differenced to one person's ride, and a step worked out again on each read would move when a member deletes its account, which could show one other person's ride. System only: RLS on, no policy, no grant. **Retention:** the current semester; the job deletes past ones. No per-campus totals yet: `private.impact_totals` has no small-group floor, so its reader must add one.

#### 6.11.8 `app_settings` (public, P1)
**Purpose:** every tunable: feature flags, windows, limits, the wallet kill switch, the emergency numbers. **Section 03 §1.6, section 04 §9 and section 08 list the keys and defaults**; this section fixes the shape and the visibility. The console builds its forms from these columns (section 06 §11).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `key` | text | no | — | PK; `key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'` |
| `value` | jsonb | no | — | validated against `value_schema` by `private.validate_setting(key, value)`; product wallet values ≤ the `wallet.legal.*` values |
| `value_schema` | jsonb | no | — | a small JSON-Schema subset (`type`, `minimum`, `maximum`, `enum`, `items`) |
| `visibility` | setting_visibility | no | `'staff'` | `public` (anon too, through `get_public_config()`), `member`, `staff` |
| `editable` | boolean | no | true | false for `wallet.legal.*` and, in production, `profile` |
| `setting_group` | text | no | — | console grouping (`group` is a reserved word) |
| `phase` | text | no | — | `P1`, `Core`, `X1` … `X7` |
| `description_key` | text | no | — | i18n key of the help text |
| `version` | integer | no | 1 | the console saves with `expected_version` (section 06) |
| `updated_by` | uuid | yes | null | FK → `profiles(id)` (set null) |
| `reason` | text | yes | null | required by `admin_update_settings` |
| `updated_at` | timestamptz | no | now() | |

- **`public` rows:** `auth.provider`, `app.min_version`, `app.maintenance`, `app.environment_label`, `wallet.provider`, `map.tiles_source`, `map.tiles_url`, `map.glyphs_url`, `map.sprite_url`, `support.contact_email` (section 01 §6.1 C4 and §21). **`member` rows:** `features.*`, `profile`, `live.start_offset_s`, the member-facing rules (`trip.publish_horizon`, `request.note_max_chars`, `cancel.*`, `noshow.*`, `contest.window`, `late.*`, `ratings.*`, `chat.max_chars`), `wallet.enabled`, `wallet.topup_presets_minor`, `wallet.topup_min_minor`, `wallet.withdraw_min_minor`, `wallet.max_balance_minor`, `wallet.max_inflow_month_minor`, `wallet.legal.*`, `urgence.numbers` (X5: 112 police, 140 Red Cross, 125 Civil Defence, each with its source URL and check date, research 09 §7.1 [V]). Everything else (`limits.*`, `match.*`, `moderation.*`, `notify.*`, `traffic.*`, `eta.*`, `visibility.*`) is `staff`.
- **Not settings:** the sign-in gate (allowed tenants and e-mail domains) is deploy-time configuration in the GUCs `app.auth_allowed_tids` and `app.auth_allowed_email_domains` (section 01), never editable from the console (see §15 for section 08's `auth.*` keys).
- **RLS:** SELECT `public` and `member` rows; admins read everything through `admin_list_settings`. No DML (`admin_update_settings`, admin, reason, audited with the old and new values).
```sql
create policy app_settings_select on public.app_settings for select to authenticated using (
  visibility in ('public','member'));
```
- **Grants:** `select (key, value, value_schema, visibility, editable, setting_group, phase, description_key, version, updated_at)`.
- **Retention:** the current value only; the history is in `audit_log`; a booking's money rules are frozen in `bookings.rules_snapshot`. **Inventory:** configuration · **R**.

### 6.12 Wallet (X6, schema `wallet`, MockWallet « MODE TEST »)
In production the licensed partner's books are authoritative and these tables **mirror** the instructions sent and the confirmations received; in every environment we run, the MockWallet plays the partner and these tables are the fictitious money (research 10 §4.1; PLAN PAY-2). The `wallet` schema is not exposed (research 10 §4.3, section 08 AZ-1): **no direct reads, no policies, no grants**. Members read through `get_wallet_summary()`, `list_wallet_holds()`, `list_wallet_history(p_cursor)`, `get_topup(id)`, `get_withdrawal(id)`; staff through audited `admin_*` wallet RPCs. Every movement is a `SECURITY DEFINER` function or a `svc.*` function called by `wallet-webhook`. RLS is still enabled on every table (defence in depth if the schema is ever exposed by mistake, AZ-2).

#### 6.12.1 `wallet.wallet_accounts`
*As built (noted Sat 2 Jan 2027):* what deleting an account does to its wallet accounts is in
`docs/design/review-log.md`, X6-7.

**Purpose:** the ledger accounts: per member `user_available`, `user_held`, `user_withdraw_pending`, `user_receivable`; system `ext_topup_clearing`, `ext_withdraw_clearing`, `platform_suspense`, `platform_writeoff` (research 10 §4.3).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `owner_id` | uuid | yes | — | FK → `public.profiles(id)` (set null = pseudonymised); CHECK system kinds have `owner_id is null`; member kinds have `owner_id is not null or closed_at is not null` |
| `kind` | wallet_account_kind | no | — | |
| `currency` | char(3) | no | `'USD'` | CHECK `= 'USD'` in v1 |
| `balance_minor` | bigint | no | 0 | CHECK `kind not in ('user_available','user_held','user_withdraw_pending','user_receivable') or balance_minor >= 0` (**no overdraft, ever**) |
| `version` | bigint | no | 0 | +1 per applied leg |
| `provider` | wallet_provider | no | `'mock'` | a production build refuses `mock` unless `WALLET_ALLOW_MOCK=true` (research 10 §4.11) |
| `created_at`, `updated_at` | timestamptz | no | now() | |
| `closed_at` | timestamptz | yes | null | at deletion (balance 0 required) |

- **Keys:** `unique (owner_id, kind, currency) where owner_id is not null`; `unique (kind, currency, provider) where owner_id is null and closed_at is null`.
- **Balance guard:** a `BEFORE UPDATE` trigger raises unless `current_setting('cousj.ledger_apply', true) = 'on'`, which only `wallet.apply_ledger_leg()` sets with `set_config(…, true)` (transaction-local) [I].

#### 6.12.2 `wallet.wallet_journals` (new; section 03)
**Purpose:** the header of one balanced movement (a top-up, a hold, a release, a split …), carrying the idempotency key.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `kind` | wallet_journal_kind | no | — | |
| `idempotency_key` | text | no | — | unique; `sha256(op ‖ entity_id ‖ seq)` (research 10 §4.5) |
| `ref_type` | text | no | — | `in ('booking','hold','topup','withdrawal','adjustment','dispute')` |
| `ref_id` | uuid | no | — | |
| `actor_id` | uuid | yes | null | **no FK**; null = system |
| `reason` | text | yes | null | CHECK `kind not in ('admin_adjust','reversal') or reason is not null` |
| `created_at` | timestamptz | no | now() | |

#### 6.12.3 `wallet.wallet_ledger` (append-only)
**Purpose:** the journal lines: 2+ legs per journal summing to zero.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `journal_id` | uuid | no | — | FK → `wallet_journals(id)` (restrict) |
| `account_id` | uuid | no | — | FK → `wallet_accounts(id)` (restrict) |
| `amount_minor` | bigint | no | — | `<> 0`, signed |
| `currency` | char(3) | no | `'USD'` | |
| `prev_hash`, `row_hash` | bytea | no | — | hash chain (section 08 §10.3): `row_hash = sha256(prev_hash ‖ canonical row)` |
| `created_at` | timestamptz | no | now() | |

- **Invariants in the database:** (1) a deferred constraint trigger `wallet.check_journal_balanced()` raises unless each journal has ≥ 2 legs, one currency and `sum(amount_minor) = 0`; (2) `wallet.apply_ledger_leg()` (`after insert for each row`) adds the amount to `wallet_accounts.balance_minor`, so the CHECK rejects any overdraft, and accounts are locked in id order (research 10 §4.5: two concurrent holds on one balance → exactly one succeeds); (3) `private.forbid_update_delete()` on both tables plus a `TRUNCATE` trigger that raises unless `app.env <> 'production'` and `cousj.allow_demo_reset = 'on'` (`demo:reset` only).
- **Note as built (Tue 22 Dec 2026, B23):** the staging reset does not use the `cousj.allow_demo_reset` guard of item (3). `tools/seed/demo-wipe.sql` deletes the members' rows (the append-only tables included, the wallet ones when they exist) as `supabase_admin` under `set local session_replication_role = replica`, inside one transaction with the demo load, and only when the database's own `app.env` is `staging`; the replica role is put back to `origin` before the load, so the load runs under every trigger. The GUC stays the design for a wallet-side TRUNCATE if B82 wants one.
- **Keys/indexes:** `(journal_id)`, `(account_id, id desc)`.
- *As built Sat 26 Dec 2026 (B82 part 1):* the wallet tables are append-only through their own `wallet.forbid_change` (no retention exception), not `private.forbid_update_delete`; posting goes through `private.post_journal` only; it takes the ledger's advisory lock before any account row. A row's hash covers its journal's header too. `wallet.check_journal_balanced()` is `SECURITY DEFINER`, since a deferred trigger runs as the session's role. The nightly `wallet-invariants` job records a failed run when the books disagree; the checkpoint in `audit_log` (08 §10.3) is owed, so a removed newest line shows only as a balance mismatch.

#### 6.12.4 `wallet.wallet_holds`
**Purpose:** one hold per booking occurrence, placed at acceptance at the locked price (the maximum), settled by arrival, a cancellation rule, a no-show rule or an admin (section 03 §3.19).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `booking_id` | uuid | no | — | FK → `public.bookings(id)` (restrict); unique |
| `payer_id`, `payee_id` | uuid | yes | — | FK → `public.profiles(id)` (set null) |
| `currency` | char(3) | no | `'USD'` | |
| `held_minor` | bigint | no | — | `> 0` |
| `released_minor`, `returned_minor` | bigint | no | 0 | `>= 0`; CHECK `released_minor + returned_minor <= held_minor` |
| `status` | hold_status | no | `'held'` | CHECK `status <> 'settled' or (released_minor + returned_minor = held_minor and outcome is not null and settled_at is not null)` |
| `outcome` | hold_outcome | yes | null | |
| `rule` | hold_rule | yes | null | which rule scheduled or settled it |
| `tier` | text | yes | null | `in ('T0','T1','T2')` (section 03 DL-4) |
| `release_at` | timestamptz | yes | null | |
| `dispute_id` | uuid | yes | null | FK → `public.disputes(id)` (set null) |
| `settled_at` | timestamptz | yes | null | |
| `created_at`, `updated_at` | timestamptz | no | now() | |

- **Indexes:** `(status, release_at) where status = 'scheduled'` (release job); `(payer_id, status)`, `(payee_id, status)`.
- *As built Sun 27 Dec 2026 (B85):* `private.wallet_share` gives the driver's part of a held price: late cancel half; absent passenger all, absent driver none, once the mark is confirmed; late arrival half over 5 min and none over 15 unless the mark is voided; a contest holds. A completed seat on a trip to campus also waits `late.reevaluate_window` after the arrival.
- *As built Sun 27 Dec 2026 (B84):* a trigger on a new booking with a request holds the locked price (a weekly renewal pays nothing yet); a short balance refuses the booking with `insufficient_funds`. `private.job_release_due` reads how each seat ended: cancelled returns everything, completed pays the final price after 03 §3.9's tier, a late trip stays held. No `release_at` is stored and no `scheduled` status is used yet.
- *As built Sat 26 Dec 2026 (B82 part 2):* `private.wallet_hold`, `wallet_settle` and `wallet_close_member`; a hold exists only when both members are demo members (08 W-3), each given US$20.00 the first time a ride needs their wallet. The kill switch is a trigger on `wallet.enabled`, so it runs however the setting is changed; it writes the setting's own audit row, not one of its own, and leaves `payment_mode` as it is. `svc.delete_account` closes a deleted member's wallet (a ride already completed or marked no-show is paid its final price first; it never waits for the ledger's lock, so a busy ledger refuses that deletion until the job's next run), and a `before delete` trigger on `profiles` does the same for any other route; its record is the write-off journal (reason `account_deleted`), with no `audit_log` row.

#### 6.12.5 `wallet.wallet_topups` (new)
**Purpose:** a top-up's life (`pending → completed | failed | expired`); the ledger is credited only on `completed`. Presets US$5/10/20 or a custom amount from US$1 (APP-CONCEPT §2).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `user_id` | uuid | yes | — | FK → `public.profiles(id)` (set null) |
| `amount_minor` | bigint | no | — | `>= 100`; within the limit headroom (RPC) |
| `currency` | char(3) | no | `'USD'` | |
| `channel` | topup_channel | no | — | |
| `status` | topup_status | no | `'pending'` | |
| `provider` | wallet_provider | no | `'mock'` | |
| `provider_ref` | text | yes | null | `unique (provider, provider_ref)` |
| `idempotency_key` | text | no | — | unique |
| `failure_code` | text | yes | null | |
| `created_at`, `updated_at` | timestamptz | no | now() | |
| `completed_at` | timestamptz | yes | null | |

#### 6.12.6 `wallet.withdrawals`
**Purpose:** a withdrawal to Whish, OMT or a bank account, from US$1, after step-up re-authentication (APP-CONCEPT §2; section 08 §5.9).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `user_id` | uuid | yes | — | FK → `public.profiles(id)` (set null) |
| `amount_minor` | bigint | no | — | `>= 100` |
| `currency` | char(3) | no | `'USD'` | |
| `destination_kind` | withdrawal_method | no | — | |
| `destination_hint` | text | yes | null | `is_clean_text(destination_hint, 40)`: a masked label only (`Whish ••23`); never a full account number (the partner holds destinations) |
| `status` | withdrawal_status | no | `'requested'` | |
| `sso_session_id` | uuid | no | — | the `private.session_sso` row whose `sso_at` passed the step-up check |
| `provider` | wallet_provider | no | `'mock'` | |
| `provider_ref` | text | yes | null | |
| `idempotency_key` | text | no | — | unique |
| `failure_code` | text | yes | null | |
| `created_at`, `updated_at` | timestamptz | no | now() | |
| `completed_at` | timestamptz | yes | null | |

#### 6.12.7 `wallet.wallet_provider_events` (new)
**Purpose:** the inbox of signed MockWallet (later partner) events: HMAC checked, deduplicated, applied monotonically (research 10 §4.5; PLAN PAY-7).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `provider` | wallet_provider | no | — | |
| `event_id` | text | no | — | `unique (provider, event_id)` |
| `signature_ok` | boolean | no | — | |
| `payload` | jsonb | no | — | opaque references, amounts, statuses; no names, phones or card data (BD 13790 Annex 3(3), PLAN F31) |
| `received_at` | timestamptz | no | now() | |
| `processed_at` | timestamptz | yes | null | |
| `outcome` | text | yes | null | `in ('applied','duplicate','rejected_signature','rejected_stale','ignored')` |

#### 6.12.8 `wallet.wallet_adjustments` (new; section 08)
**Purpose:** an admin adjustment waiting for a second admin when it exceeds the four-eyes threshold (US$20, research 10 §4.9).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `journal_spec` | jsonb | no | — | the legs to post |
| `amount_minor` | bigint | no | — | `> 0` |
| `reason` | text | no | — | `is_clean_text(reason, 500)` |
| `requested_by` | uuid | no | — | no FK |
| `approved_by` | uuid | yes | null | CHECK `approved_by is null or approved_by <> requested_by` |
| `status` | text | no | `'pending'` | `in ('pending','approved','rejected','posted')` |
| `journal_id` | uuid | yes | null | FK → `wallet_journals(id)` once posted |
| `created_at`, `decided_at` | timestamptz | — | — | |

#### 6.12.9 `wallet.wallet_recon_exceptions` (new; section 03) — go-live only, not built in v1
**Purpose:** nightly reconciliation mismatches against a licensed partner's statement (research 10 §4.6, lean). **Critic pass (28 Sep 2026):** not created in v1: with MockWallet the database ledger *is* the fictitious money, so reconciling it against MockWallet would compare the ledger with itself. The spec below is kept for the partner go-live. The X6 migration therefore creates eight wallet tables, not nine.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `run_on` | date | no | — | |
| `kind` | text | no | — | `in ('missing_in_ledger','missing_at_provider','amount_mismatch','stuck')` |
| `provider_ref` | text | yes | null | |
| `journal_id` | uuid | yes | null | |
| `detail` | jsonb | no | `'{}'` | amounts and states, no personal data |
| `acknowledged_by` | uuid | yes | null | |
| `acknowledged_at` | timestamptz | yes | null | |
| `created_at` | timestamptz | no | now() | |

**Wallet table facts (all nine):** RLS enabled, no policy; no grants to `anon` or `authenticated`; `service_role` only through `svc.*`. **Retention:** legal: in production set by USJ legal and the partner's AML retention (≥ 5 years at the partner, research 10 §4.10) [U, open question 3]; in every environment we run (fictitious money) `demo:reset` may truncate; `wallet_provider_events` 90 days; `wallet_recon_exceptions` 12 months. At account deletion the owner reference is set null (pseudonymised). **Inventory:** balances, holds, movements · **F** · the owner (RPC), admins in disputes and reconciliation (audited) · contract (`wallet_terms` consent) + legal.

### 6.13 Operations (private)

#### 6.13.1 `private.idempotency_keys` (Core, new; section 03 §1.4)
| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `user_id` | uuid | no | — | |
| `key` | uuid | no | — | the client's `p_client_request_id` |
| `rpc` | text | no | — | |
| `args_hash` | text | no | — | sha256 of the canonical arguments |
| `response` | jsonb | yes | null | stored by `private.idem_finish` |
| `created_at` | timestamptz | no | now() | |

**Keys:** PK `(user_id, key)`. **Retention:** 7 days. **Inventory:** retries · **X** · system only.

#### 6.13.2 `private.rate_limit_counters` (Core, new; section 08 §14)
| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `action` | text | no | — | the action and its window length in seconds, `<action>@<seconds>`: e.g. `search_trips@600`, `search_trips@86400`, `send_message@60` (amended Fri 13 Nov 2026, B11b cross-check: 08 §14.2 gives one action two limits, and two windows that start at the same instant must not share a row; `private.rl_hit` builds it from its `p_action` and `p_window`). `rate_limit_counters_action_chk`: `action ~ '^[a-z][a-z0-9_.]*@[1-9][0-9]*$'`, one `@` then the whole seconds in digits; `rl_hit` refuses a window that is not whole seconds (`invalid_input`, rule `whole_seconds`) (amended Fri 13 Nov 2026, B11b final review) |
| `subject` | text | no | — | whom or what is limited: a member id, a conversation and member id (chat), a trip or series id (their edits, B47) or a hashed IP for pre-auth paths |
| `window_start` | timestamptz | no | — | fixed window |
| `hits` | integer | no | 0 | |

**Keys:** PK `(action, subject, window_start)` (`private.rl_hit` upserts). **Retention:** 48 h after the window ends, that is until `window_start` + the window's seconds (the `@` suffix of `action`) + 48 h (amended Fri 13 Nov 2026, B11b cross-check: a flat 48 h after `window_start` would reset a counter whose window is longer, such as 08 §14.2's 5 contests per week). **Inventory:** anti-abuse · **X** · system only.

#### 6.13.3 `private.traffic_api_usage` (X2, new; section 04 §3.6.4)
**Purpose:** the traffic adapter's budget guard: one row per external call, **no coordinates, no durations**.

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `called_at` | timestamptz | no | now() | |
| `purpose` | traffic_purpose | no | — | `publish`, `insertion`, `t_minus_15` |
| `trip_id` | uuid | yes | null | no FK |
| `provider` | text | no | — | `in ('mapbox')` |
| `http_status` | smallint | yes | null | |
| `ok` | boolean | no | — | |

**Indexes:** `(called_at)`, `(provider, called_at)`. **Retention:** 13 months (the cost table needs a year of counts). **Inventory:** cost control · **X** · admins (counts).

#### 6.13.4 `private.job_runs` (P1, new; section 03 §6)
| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `job` | text | no | — | |
| `started_at` | timestamptz | no | now() | |
| `finished_at` | timestamptz | yes | null | |
| `rows` | integer | yes | null | |
| `error` | text | yes | null | ≤ 1,000 characters, no personal data |

**Indexes:** `(job, started_at desc)`. **Retention:** 90 days. **Inventory:** monitoring · **X** · admins.

#### 6.13.5 `private.audit_log` (P1, append-only)
**Purpose:** who did what, when and why: every privileged, moderation, money, role, consent, export and deletion action, and every staff read of member data (Supabase keeps Auth audit logs only briefly [V, research 05 verification #2], so the app keeps its own).

| Column | Type | Null | Default | Constraint / note |
|---|---|---|---|---|
| `id` | bigint | no | identity | PK |
| `at` | timestamptz | no | now() | |
| `actor_id` | uuid | yes | null | **no FK**; null for `system` |
| `actor_kind` | actor_kind | no | — | |
| `action` | text | no | — | `~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'`, e.g. `booking.accept`, `report.view`, `settings.update` (section 06 §17 console codes + section 08 §13.4 security and member codes) |
| `entity` | text | no | — | table name |
| `entity_id` | text | no | — | |
| `diff` | jsonb | no | `'{}'` | changed fields `{field: [before, after]}`; never message bodies, e-mails, free-text report details, coordinates or tokens (section 06 §5.6) |
| `reason` | text | yes | null | |
| `request_id` | text | yes | null | the PostgREST request id when present |
| `prev_hash`, `row_hash` | bytea | no | — | hash chain (section 08 §13.4) |

- **Indexes:** `(entity, entity_id, at desc)`; `(actor_id, at desc)`; `(at)`.
- **RLS:** enabled, no policy. **Grants:** none; admins read through `admin_list_audit` (itself audited).
- **Retention:** 12 months, except money actions, which follow the ledger (section 08 §20.4) (an `account.deleted` row also stays while that member still has consent records, Sun 27 Dec 2026); the weekly job writes a checkpoint hash before it deletes, and it is the only code allowed past the append-only trigger (`cousj.retention_job = 'on'`, transaction-local). *(As built Sat 26 Dec 2026, B43: the nightly `privacy-retention` job, not a weekly one; `private.audit_checkpoints` holds the chain's head each night and `private.audit_bridges` the gaps the removal left, both private, append-only and without personal data.)* **Inventory:** accountability · **X** · admins · legal (security obligation).

### 6.14 Policy sketches for the tables whose rule is one line
Every table above states its rule in words; these are the SQL sketches for the ones not shown inline. Each table also gets `alter table … enable row level security` and exactly one permissive `select` policy (advisor lint 0006 [V]); there is no `insert`, `update` or `delete` policy anywhere, and no `to anon` policy.

```sql
-- own rows
create policy attestations_select      on public.attestations      for select to authenticated using (user_id = (select auth.uid()));
create policy user_roles_select        on public.user_roles        for select to authenticated using (user_id = (select auth.uid()));
create policy consents_select          on public.consents          for select to authenticated using (user_id = (select auth.uid()));
create policy data_exports_select      on public.data_exports      for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_select     on public.notifications     for select to authenticated using (user_id = (select auth.uid()));
create policy impact_records_select    on public.impact_records    for select to authenticated using (
  exists (select 1 from public.bookings b where b.id = impact_records.booking_id and b.passenger_id = (select auth.uid())));
-- links
create policy series_bookings_select   on public.series_bookings   for select to authenticated using (
  passenger_id = (select auth.uid()) or driver_id = (select auth.uid()));
create policy trip_series_exceptions_select on public.trip_series_exceptions for select to authenticated using (
  private.rls_series_member(series_id));
-- reference data (readable by every signed-in user, including suspended and not-yet-onboarded ones)
create policy faculties_select         on public.faculties         for select to authenticated using (true);
create policy campuses_select          on public.campuses          for select to authenticated using (true);
create policy places_select            on public.places            for select to authenticated using (active);
create policy holidays_select          on public.holidays          for select to authenticated using (true);
create policy vehicle_models_select    on public.vehicle_models    for select to authenticated using (active);
create policy legal_documents_select   on public.legal_documents   for select to authenticated using (published_at is not null and published_at <= now());
create policy pricing_settings_select  on public.pricing_settings  for select to authenticated using (true);
create policy electricity_prices_select on public.electricity_prices for select to authenticated using (status in ('approved','superseded'));
create policy fx_rates_select          on public.fx_rates          for select to authenticated using (status in ('approved','superseded'));
-- no policy at all (deny): push_tokens, every private.* table, every wallet.* table
```
The `using (true)` policies on reference tables are deliberate and listed in `security/splinter-allow.yaml` (advisor lint 0024 flags always-true policies [V]); these tables hold no personal data and are still closed to `anon` by the missing grant.

---

## 7. Read paths: RPCs, Realtime, Storage

### 7.1 Reads that cross user boundaries
Direct table reads cover a member's own rows and the rows of the trips they are linked to. There are **no SECURITY DEFINER views**: advisor lint 0010 rates a definer view in an exposed schema as an ERROR [V], so cross-user reads are functions, and the only view (`private.impact_totals`) lives in the unexposed schema. Everything that shows a **stranger** goes through a function that returns a fixed set of fields (names from sections 03, 04, 05 and 08; section 03 owns their behaviour). Each is `SECURITY DEFINER`, `set search_path = ''`, `revoke … from public, anon`, `grant execute … to authenticated`, and re-checks the same predicates with the same internal helpers. pgTAP T-EQ-* compares, per persona, what a function returns with what the policies would allow.

| Function | Returns | Rule | Never returns |
|---|---|---|---|
| `search_trips(…)` (section 04 §2.5; `VOLATILE`, rate-limited, section 08 AZ-12) | ≤ 20 trip cards: times, seats left, for `to_campus` the caller's estimated pickup `pickup_eta_at` (the 4-minute range on the card, S0-58; section 03 §3.7) *(amended Sat 28 Nov 2026, B30 part 1a: the RPC returns `est_pickup_eta_at`, from `route_fraction`; `pickup_eta_at` is the `search-trips` field, from `refine`'s `stop_eta_at`, 04 §2.5)*, `home_label`, the departure pin, route polyline, ~~stops as points and labels **without owners**~~ the trip's two ends exact and each pickup or drop-off as an area `{kind, centre, radius_m, count}`, **without owners** (*amended Sat 28 Nov 2026, B30 part 1a: S0-95, 08 V-9; the areas from part 1b*), the campus id, the driver's full name and `verified` (the earned mark, §5.5; S0-35), the photo from X1 (never the car: review-log X1-11), reliability counts (X4), *(amended Sat 26 Dec 2026, B76)* the average with its count, which move only in groups of three revealed ratings, `price_seen_minor` (X3), detour and time fit, and *(amended Wed 23 Dec 2026, S0-58, 05 M35)* `series_weekdays`, the sorted ISO weekdays of the trip's own active, undetached series while the trip is scheduled, boarding, in progress or arrived (null otherwise; nothing else of the series) | active caller; one active campus chosen on "Where to?" (`p_campus_id`); scheduled future trips of active drivers, more than 15 min before departure (03 DL-11), not blocked either way, not the caller's own, same campus and direction, time fit ±30 min (section 08 V-1, V-2) | the weekly rule beyond those weekdays (its times, pin, id), the driver's other trips and series, other passengers' identities, the full plate, `cap_total_minor`, `energy_cost_lbp`, the driver's faculty and badge (campus update, 2 Oct 2026: S0-19, S0-20) |
| `search_passenger_requests(p_trip_id)` (section 08 V-3) | ≤ 20 open pins matching the caller's own scheduled future trip, each with pin, time needed, note, the passenger's full name and `verified` (§5.5; S0-35) | caller drives `p_trip_id`; pins of active members with `accept_invites = true`, not blocked either way, same `campus_id` and direction as the trip | anything else about the passenger, including faculty and badge (S0-19, S0-20) |
| `get_trip(p_trip_id)` (sections 05 and 08) | the trip card plus `relation` ∈ `driver`, `passenger`, `requester`, `invitee`; for the driver and passengers, **every stop with its owner's name** (APP-CONCEPT: "after acceptance, everyone in the car sees every stop with names"), the conversation id, the live session id while active, `driver_started_at` (null until the driver taps Start trip, §6.3.3; S0-58) and, for a passenger, their pickup stop's `planned_eta_at` and `promised_at` (the pickup range, section 03 §3.7); `verified` (§5.5) beside every name it returns (the driver's for every linked viewer, each stop owner's for the driver and passengers; S0-35); and *(amended Wed 23 Dec 2026, S0-58, 05 M35)* for a passenger and a requester `series_weekdays` as on a search row (the person card's weekly line; the driver's page has none) | the caller is linked to the trip (`rls_trip_linked`); otherwise `not_found` (never reveals a block) | names to requesters and invitees |
| `get_person_card(p_user_id)` (section 05) | `{id, first_name, last_name, verified, faculty {code, name} or null (optional, S0-20; riders see it here only, S0-36), avatar signed-URL handle, is_demo, reliability counts (X4), rating average and count when ≥ 3 (X4)}`; `verified` is the earned mark (§5.5), shown as "✓ Verified" with its one-line explanation (07); membership is the fixed line "Signed in with a USJ account", not a field (identity rules, 2 Oct 2026: S0-35 replaced S0-19's "USJ verified" on every member) | `private.in_ride_context(caller, p_user_id)`, else `not_found` | e-mail, status, IdP ids, badge, badge source, the date the mark was earned (`verified_at`, staff only; S0-38) or anything else about it |
| `get_trip_vehicle(p_trip_id)` (section 08 AZ-10) | model and colour; the plate only from confirmation to trip end + 1 h (X1-2) | the caller is linked to the trip | the owner's other cars |
| `get_my_account_state()` | own `profile_private` (without `badge_source`), roles, documents awaiting acceptance, deletion blockers summary | the caller (also while suspended or banned) | IdP ids, the badge |
| `get_my_recent_campuses()` (campus update, 2 Oct 2026; the "Where to?" card, S0-31) | ≤ 3 active campus ids, most recent first, each with the date last chosen | the caller's **own rows only**, derived, no stored list: the `campus_id` of each row where I chose a campus (my one-off trips as driver, my `trip_series`, my `ride_requests`, my `series_bookings` through their series, my `passenger_requests`; a request's campus is its trip's), ranked by the latest `created_at` per campus; same pattern as 05's `get_my_recent_pins()`, and it may be folded into 05's `get_home`. It reads only rows the retention rules still keep (trips until they are pseudonymised at 12 months, closed ride requests 30 days, pins 7 days after their time), through the existing `(driver_id, …)` and `(passenger_id, …)` indexes of `trips`, `trip_series`, `ride_requests` and `series_bookings`; `passenger_requests` only has `(passenger_id) where status = 'open'`, which is enough because its rows are deleted 7 days after their time [I] | anyone else's trips |
| `get_wallet_summary()`, `list_wallet_holds()`, `list_wallet_history(p_cursor)`, `get_topup(id)`, `get_withdrawal(id)` (X6) | the caller's balances, holds and legs, marked "(fictitious)" | the caller's own accounts | anyone else's money |
| `get_impact_summary()` (X3) | own and campus totals from `private.impact_totals` (as built, B72: the member's own figures, and in `community` USJ's totals this semester up to the last day of `private.impact_steps`, null before the first (§6.11.7); no campus totals yet; `set_commute_counterfactual(answer)` stores 04 §8.1's answer) | active caller | per-person figures of others; groups under 5 members |
| `get_public_config()` (anon) | `key, value` of `app_settings` rows with `visibility = 'public'` | anyone | everything else |

- **Pickup range and start state (amended Thu 8 Oct 2026, S0-58).** Section 05's `get_home` returns, in `next_occurrence` for a booked passenger, the same three fields as `get_trip`: the pickup stop's `planned_eta_at` and `promised_at` and the trip's `driver_started_at`. The app derives the 4-minute range and the status line from them (section 03 §3.7); nothing new is stored. `get_trip` returns `driver_started_at` rather than the live session, because passengers cannot read an ended session (§6.10.1) and the trip clock also sets `started_at`.
- **As built, trip-day state (B38, Thu 17 Dec 2026).** `get_trip` gives the driver the trip's `boarding_at`, `started_at` and `arrived_at` and `seats`: every seat that is not cancelled, in pickup order, each with `booking_id`, `status`, `pickup_seq`, `at_pickup_at`, `boarded_at` and the instants « I'm here » (pickup − 15 min) and « Absent » (pickup + `noshow.absent_after_pickup`) open (`here_opens_at`, `absent_opens_at`); a booked passenger gets the same three clock marks and, in `my_booking`, `at_pickup_at`, `boarded_at` and `driver_report_opens_at` (pickup + `noshow.driver_report_after_pickup`); a requester gets none. `driver_started_at` follows with its column (B38a). *Amended Thu 17 Dec 2026 (B38 seat riders; decisions log):* each seat also carries `rider`, the booked passenger as every member read shows a member (`private.person`: `id`, `first_name`, `last_name` and the boolean `verified`; null across a block, DM-7, and for a suspended, banned or deleting rider), so the driver's trip-day peek names who is next; the driver's `stops` do not carry the rider. A passenger has no `seats`; another rider reaches them only through `co_riders`. *Amended Tue 22 Dec 2026 (DS-07; decisions log):* each seat also carries `code_state`, `get_pickup_code`'s three states seen from the driver's side: `open` (the driver may still type the pickup code: a confirmed seat, or one the passenger marked on board, for which the server still takes the code, 03 BK-5), `used` (the code boarded the seat) or `locked` (five wrong codes, or the driver boarded the seat without the code); null on a seat that is not live. It reads `private.pickup_codes` without making a row and carries neither the code nor the number of tries, so the driver learns only what a refused `submit_pickup_code` already says; the passenger's and the requester's answers are unchanged.
- **Person fields in every member read (identity rules, Fri 2 Oct 2026; S0-34, S0-35).** Wherever a read above, or section 05's `list_ride_requests`, `get_ride_request` and `list_conversations`, returns another member's name, it returns the **full name** (`first_name`, `last_name`; the app shortens it to the given name and the family initial, "Maya K.", only on the map chips and the stop list, section 07) and, on the same person object, **`verified`** (boolean) = `private.is_verified(that member)` (§5.5). Section 05's `get_my_profile` returns the caller's own mark the same way, as `verified` (05 M15; shown when earned and nothing otherwise: 07 OQ-UI-16 and index OQ-ST-19, settled on that default by S0-38). Nothing else about the mark ever reaches a member: no date, no reason, no "new" flag; since S0-38 there is no "lost" state to hide, as the mark, once earned, stays. Stops shown before acceptance still carry no owner, so no name and no mark (DM-6; 05 P3). Membership needs no field: every member signed in with USJ, and the app states it once as plain text, "Signed in with a USJ account" (the sign-in screen and the person card).

### 7.2 Realtime (policies on `realtime.messages`)
Realtime runs **private channels only** (section 01 §12). Topics, with the payloads section 08 §6.8 allows:

| Topic | Sender | Receivers | Payload |
|---|---|---|---|
| `user:<uid>` | the database (`realtime.send`, private) | that user | `notification.created`, `account.changed`: ids and states; `live.restart` `{"session_id": …}` to the driver after a roster change (*as built Thu 17 Dec 2026, B38a M1*) |
| `trip:<trip_id>` | the database | the trip's participants | `trip.updated`, `roster.changed`: ids and states (*`eta.updated` not sent here, below*) |
| `conversation:<id>` | the database, after `send_message` | the two members | `message.created` `{"message_id": …}`; the body is fetched under RLS |
| `live:<live_session_id>` (Core since S0-58) | the driver's client | confirmed or boarded passengers while the session is active | section 04 §5.4 payload v2 `{v, seq, ts, status, lat, lng, acc, hdg, eta: {stops: [{seq, s}], campus_s, src}}` (`eta.stops`: every remaining stop's ETA, at most 4; S0-58) (no coordinates while `status = 'starting'`); client broadcast, event `pos`, **not persisted** [V, research 09 §3.1]; the database also sends `live.ended` `{"session_id": …, "reason": "ended"}` to everyone on the topic when the session ends, for every end the stop rules, the kill switch and the cap job write (not the driver's own `stop_live_session`, nor the stale-session end inside `start_live_session`: there the driver's own app is the one that stops or restarts sharing) (*as built Thu 17 Dec 2026, B38a M1*) |

```sql
-- one permissive policy per command (advisor 0006); every branch checks its own prefix,
-- because policies are OR-combined (research 09 §3.2)
create policy realtime_select on realtime.messages for select to authenticated using (
  realtime.messages.extension = 'broadcast'
  and realtime.messages.topic = (select realtime.topic()) and (
       (select realtime.topic()) = 'user:' || (select auth.uid())::text
    or ((select realtime.topic()) like 'trip:%'
        and private.rls_trip_participant(private.topic_uuid((select realtime.topic()))))
    or ((select realtime.topic()) like 'conversation:%'
        and private.rls_conversation_member(private.topic_uuid((select realtime.topic()))))
    or ((select realtime.topic()) like 'live:%'
        and (private.rls_can_watch_live(private.topic_uuid((select realtime.topic())))
             or private.rls_can_send_live(private.topic_uuid((select realtime.topic())))))));
create policy realtime_insert on realtime.messages for insert to authenticated with check (
  realtime.messages.extension = 'broadcast'
  and (select realtime.topic()) like 'live:%'
  and private.rls_can_send_live(private.topic_uuid((select realtime.topic()))));
-- no presence policy (presence denied); no staff branch: admins and moderators never see a position (section 04 PV-5)
```
- *(Amended Sat 28 Nov 2026 (B28 part 2b; decisions log).)* The `trip:` branch calls `private.rls_trip_topic((select realtime.topic()))`, an RLS helper that returns `private.rls_trip_participant(private.topic_uuid(topic))`, so `authenticated` executes only `private.rls_*` (T-FN-2) and `topic_uuid` stays the owner's; the `conversation:` and `live:` branches take the same form when they come. `trip.updated` is `{trip_id: the topic's uuid, edit_seq, route_version}`, each counter digits only and at most 2^31 − 1, taken on a `trip:` topic only.
- *(Amended Fri 13 Nov 2026, B12 review round 1.)* `realtime.messages.topic = (select realtime.topic())`: each branch checks the topic in the setting, so without this line a session whose `realtime.topic` is its own topic could read every stored row of every topic with no topic filter of its own. Realtime's own join and replay reads filter by topic, so this is defence in depth (pgTAP `12-realtime.test.sql`).
- *(Amended Fri 13 Nov 2026, B12 review round 1.)* "Ids and states" is a list of keys per event, each with its kind of value, enforced by `private.broadcast`: `notification.created` `{notification_id: uuid}`; `account.changed` `{status: account_status}`, with `seq` (a whole number ≥ 0) and `final` (a boolean) optional. A free state word or whole number would let a name or a fixed-point coordinate through. *(Amended the same day, round 2.)* `seq` is a small counter: digits only (no `2.0`), at most 2^31 − 1, so one large number cannot carry a packed lat and lng or a name. *(Amended the same day, B12 pass 3.)* `account.changed` is `{status}` only, as 05 §8 and the table above say: `seq` and `final` are gone, so no number at all rides on it. B28 and B35 add their events' lists. *(As built Tue 15 Dec 2026, B35 part 1b; decisions log.)* `message.created` is `{message_id}`, a whole number of digits only that must be the id of a message of the topic's own conversation; an AFTER INSERT trigger on `messages` (`private.broadcast_message_created`) sends it, and the `conversation:` branch calls `private.rls_conversation_topic`, the `trip:` branch's form. *(As built Thu 17 Dec 2026, B38a M1; decisions log.)* An open channel is checked once at join, so every end of a session (`private.end_live_sessions`, the kill switch, the cap job) now calls `private.notify_live_ended`: `live.ended` `{session_id, reason}` on `live:<id>`, whose `reason` is always the word `ended` (a watcher cannot tell a block from the cap), and, for `roster_changed` only, `live.restart` `{session_id}` to the driver on his own `user:` topic. `private.broadcast` sends `live.ended` only for a session already ended and `live.restart` only for the topic's driver and a `roster_changed` end. *(As built Thu 17 Dec 2026, B38a part 2; decisions log.)* The `live:` branch calls `private.rls_live_topic` and `realtime_insert` calls `private.rls_live_send_topic` (the same helper form, since `authenticated` cannot execute `topic_uuid`). Both require an active member. A watcher is refused when a block separates them from the driver (a block does not end a boarded seat), and `realtime_insert` also requires the row's topic to equal the sending topic (`realtime.messages.topic = (select realtime.topic())`, as the select policy does); it does not test the event name, since Realtime's write check inserts the topic and extension only.
- *(As built Fri 18 Dec 2026, B38 part 1e; decisions log.)* `roster.changed` on `trip:` is `{trip_id}` and nothing else: the topic's own id of an existing trip, so no seat count, status, booking or person id and no name rides on it (a count or a status would show a rider that a rider hidden from them by a block, DM-7, exists or moved; the payload tells nothing, but the event's timing can show that some seat changed, as the stop list of `live:` payload v2 and the car stopping already do, an accepted residual). A statement trigger on `bookings` (`private.broadcast_roster_changed`) sends it once per trip and statement when a seat enters or leaves the live set (`confirmed`, `boarded`): a seat booked, boarded, cancelled, dropped off or marked no-show. `eta.updated` is not sent by the database: a planned time moves only with `route_version` (`trip.updated`), and the live times ride the `live:` payload v2 (04 §5.4).
- Authorisation is cached per connection until the JWT is refreshed [V, research 05 verification #39]. Instant revocation of a live share is a **new topic**: a roster change ends the session and the driver's app starts a new uuid (research 09 §3.2). For `trip:` and `conversation:` topics the residual window after a cancellation carries ids and states only, never content [I].
- Database-originated broadcasts are stored in `realtime.messages` for up to 4 days [V, research 09 §3.1]; that is why they carry ids and states only. Positions never use them.

### 7.3 Storage
- Buckets (section 01 §11), all **private**: `avatars` (X1, re-encoded JPEG images, `{user_id}/{uuid}.jpg`; amended Wed 7 Oct 2026, ADD-SEC-RECON: one format, 01 §11), `exports` (Core, `{user_id}/{export_id}.zip`), `fuel-snapshots` (X3, admins only). No `vehicle-photos` bucket in v1.
- **`storage.objects` has no policy for `anon` or `authenticated`**, so no client can list, read or write an object directly (section 08 §6.9). Every object operation is done by an Edge Function with the service role after an authorisation check through `svc.*`:
  - `media-upload` (X1): JWT verified, a `multipart/form-data` body with one file part that has a filename (WAFs treat it as a file upload, 01 §7.4), JPEG only by magic bytes (amended Wed 7 Oct 2026, ADD-SEC, ADD-SEC-RECON: PNG dropped, the app sends JPEG only, 01 §11), ≤ 2 MB and ≤ 1024 px, re-encoded (EXIF and GPS dropped), written to the caller's own folder, the previous object deleted, then `svc.set_avatar(uid, path)` updates `profiles.avatar_path`;
  - `get-media-url` (X1): returns a 10-minute signed URL only to the owner or a member for whom `private.in_ride_context(caller, owner)` is true (and to a moderator handling an open report on the owner, audited);
  - *Amended Tue 15 Dec 2026 (B56, `docs/design/review-log.md` X1-8 and X1-9):* `media-upload` caps 1024 px a side and refuses progressive and CMYK JPEGs; `get-media-url` gains a search branch (`trip_id`) and answers `not_found` to a blocked pair, a suspended caller or a suspended owner; DTOs carry `has_photo` only, and `avatar_path` leaves the client grant of `profiles`.
  - `export-my-data` (Core): writes the zip and returns a 15-minute signed URL to its owner;
  - `fuel-price-fetch` (X3): writes the fetched page snapshot; the console gets a signed URL from an admin RPC.
- Tests (section 08 PT-STO-01..03): listing a bucket, fetching another member's photo without a signed URL, and uploading a JPEG with GPS EXIF then checking the stored file has none.

*Amended Sat 26 Dec 2026 (B68):* no signed URL for fuel snapshots (no console download), and no declared consumption anywhere (`x3-pricing-impact.md` §8 Q5).

---

## 8. Write paths: the authorisation surface
Section 03 §4 specifies every operation. For the RLS matrix, this is what the database guarantees about who can change what:

| Table(s) | Written only by | Caller condition checked inside | Database guarantees |
|---|---|---|---|
| `profiles`, `profile_private`, `identity_links`, `session_sso` | the auth hooks (section 08 §5.5), `complete_onboarding`, `update_my_profile`, `update_my_preferences`, `svc.set_avatar`, deletion and moderation functions | own row; active member for profile edits; staff role for status | names and badge never from `user_metadata`; `(tid, oid)` unique |
| `attestations`, `consents`, `legal_documents` | `confirm_age_18`, `attest_driver`, `withdraw_driver_attestation`, `record_consent`, `accept_legal_document`, `admin_publish_legal_document` | own rows; admin for documents | one live attestation per kind; consents append-only |
| `user_roles`, `banned_subjects` | the admin role RPCs, `private.bootstrap_admin`, `admin_apply_sanction` / `admin_lift_sanction` (bans) | admin, MFA, step-up, not on self, never the last admin | audit row in the same transaction |
| `trip_series`, `trip_series_exceptions`, `trips`, `trip_stops`, `trip_changes` | `publish_trip`, `update_trip`, `update_trip_series`, `pause/resume/end_trip_series`, `cancel_trip`, `start_trip`, `interrupt_trip`, accept, cancel and no-show functions (stops), `svc.apply_route_recompute`, `admin_security_cancel`, jobs | driver = caller, active, `can_drive`; moderator for security cancels | overlap exclusion per driver; seat CHECK; `unique (series_id, occurrence_date)`; the transition trigger (§9) |
| `passenger_requests`, `ride_requests`, `route_quotes` | `create_passenger_request`, `cancel_passenger_request`, `create_ride_request`, `create_invite`, `accept_ride_request`, `decline_ride_request`, `withdraw_ride_request`, `svc.store_route_quote`, the expiry job | the passenger or the driver of the link; not blocked; the quote belongs to the caller and matches `route_version` | one pending link per passenger and trip; ≤ 5 open pins |
| `bookings`, `series_bookings` | accept functions, `cancel_booking`, `remove_passenger`, `acknowledge_trip_change`, `signal_at_pickup`, `mark_boarded`, `mark_absent`, `report_driver_no_show`, `report_arrival`, `confirm_arrival`, `open_contest`, `end_series_booking`, `admin_resolve_dispute`, materialisation and renewal | the booking's passenger or driver; windows from `rules_snapshot` | passenger overlap exclusion; one live booking per passenger and trip; transition trigger |
| `conversations`, `messages` | accept functions (open), `send_message`, `mark_conversation_read`, `admin_remove_content`, retention | member, writable, not blocked, rate limit, content filter | length CHECK; system messages have no sender |
| `notifications`, `notification_outbox`, `push_tokens` | `private.emit`, `mark_notifications_read`, `register_push_token`, `unregister_push_token`, `svc.outbox_*` | own rows | `unique (dedupe_key)` |
| `blocks`, `reports`, `moderation_actions` | `block_user`, `unblock_user`, `create_report`, the `admin_*` moderation RPCs | own blocks; any active or suspended member may report (rate limit; B39 follow-ups, the student's decision of 17 Dec 2026); moderator or admin per action; not involved (`private.assert_not_involved`) | append-only actions; evidence schema CHECK |
| `reliability_events`, `disputes`, `ratings` | cancel, absent, no-show and arrival functions; `open_contest`, `withdraw_contest`, `admin_resolve_dispute`; `submit_rating`; jobs | the parties; within `window_ends_at`; one rating per rater and booking | uniqueness per subject |
| `live_sessions`, `arrival_events` | `start_live_session`, `stop_live_session`, the trip-day functions, jobs | the driver (sessions, driver events), the booking's passenger (their events) | no coordinate column; evidence CHECK; append-only events |
| `vehicles`, `vehicle_models`, `impact_records` | `upsert_vehicle`, `delete_vehicle`, `admin_decide_vehicle_review`; migrations; `job_complete_trips` | own vehicle; moderator for reviews | model year in range; lower-only declared consumption |
| price tables, `pricing_settings`, `app_settings`, `campuses`, `places`, `holidays`, `faculties` | `svc.ingest_fuel_price`, `admin_approve_fuel_price`, `admin_reject_fuel_price`, `admin_enter_fuel_price`, `admin_set_electricity_price`, `admin_set_fx_rate`, `admin_publish_pricing_settings`, `admin_update_settings`, `admin_upsert_campus`, `admin_upsert_place`, `admin_upsert_holiday`, `admin_delete_holiday` | admin with MFA | status-only price updates; append-only `pricing_settings`; legal wallet keys not editable |
| `wallet.*` | accept, cancel, no-show, arrival and release functions; `start_topup`, `start_withdrawal`; `svc.apply_wallet_event`; the admin wallet RPCs | payer, payee or owner; `wallet.enabled`; the three-layer limits; step-up for withdrawals; a second admin above US$20 | balanced journals; no overdraft; balance only via the ledger trigger; append-only, hash-chained ledger |
| `audit_log`, `idempotency_keys`, `rate_limit_counters`, `job_runs`, `data_exports` | `private.audit`, `private.idem_*`, `private.rl_hit`, jobs, `request_data_export`, `svc.export_*` | — | append-only, hash-chained audit |

---

## 9. State machines: the database's part
Section 03 §3 is the source of truth for triggers, guards and side effects. The database adds one defence: a `BEFORE UPDATE OF status` trigger per table, `private.check_transition(tg_table_name, old.status, new.status)`, that raises `invalid_state` for any edge not listed here, whoever the caller is, so a bug in a function cannot create an impossible state. The lists are generated from section 03's transition tables, and pgTAP checks every listed edge and a sample of unlisted ones.

| Table | Allowed edges (anything else raises) | Terminal |
|---|---|---|
| `trip_series.status` | active → paused; paused → active; active or paused → ended | ended |
| `trips.status` | scheduled → boarding, in_progress, lapsed, cancelled; boarding → in_progress, lapsed, cancelled; in_progress → arrived, cancelled; arrived → completed | completed, cancelled, lapsed |
| `trip_stops.status` | pending → done, removed | done, removed |
| `passenger_requests.status` | open → matched, cancelled, expired | matched, cancelled, expired |
| `ride_requests.status` | pending → accepted, declined, withdrawn, expired, cancelled | all except pending |
| `series_bookings.status` | active → paused, ended; paused → active, ended | ended |
| `bookings.status` | awaiting_funds → confirmed, cancelled_by_passenger, cancelled_by_driver, cancelled_by_system; confirmed → boarded, completed, no_show, driver_no_show, disputed, cancelled_by_passenger, cancelled_by_driver, cancelled_by_system; boarded → completed, disputed, cancelled_by_driver, cancelled_by_system; no_show, driver_no_show, completed → disputed; disputed → completed, no_show, driver_no_show, cancelled_by_system | cancelled_* (completed, no_show and driver_no_show stay open to a dispute until their window closes) |
| `wallet.wallet_holds.status` (X6) | held → scheduled, disputed, settled; scheduled → scheduled (re-tier), disputed, release_blocked, settled; disputed → scheduled, settled; release_blocked → scheduled, settled | settled |
| `reports.status` | open → in_review, dismissed; in_review → open, actioned, dismissed, escalated; escalated → actioned, dismissed; actioned or dismissed → in_review (admin reopen; *as built Thu 17 Dec 2026, B40 part 2*: a report escalated before it closed goes on to escalated again) | none (reopenable) |
| `disputes.status` | open → decided, withdrawn | decided, withdrawn |
| `wallet.wallet_topups.status` | pending → completed, failed, expired, cancelled | all except pending |
| `wallet.withdrawals.status` | requested → completed, failed, cancelled | all except requested |
| `data_exports.status` | requested → building, failed; building → ready, failed; ready → expired | expired, failed |
| price tables `.status` | pending → approved, rejected; approved → superseded | rejected, superseded |

---

## 10. Retention and scheduled jobs

### 10.1 The retention schedule (the Law 81 Art. 90 "declared period")
Section 08 §20.7 names the sub-steps; section 03 §6 runs them in one nightly job, `privacy-retention` (`15 0 * * *` UTC = 02:15 or 03:15 Beirut) → `private.job_privacy_retention(p_now)`, which wraps each sub-step in its own `BEGIN … EXCEPTION` block and writes a `job_runs` row. Every sub-step is idempotent (a second run changes nothing) and takes the clock as `p_now`. "Trip end" = `coalesce(trips.completed_at, trips.arrived_at, trips.cancelled_at, trips.window_end_at)`.

| Sub-step (section 08 name) | Rule | Tables |
|---|---|---|
| `job_retention_chat` | read-only a week (168 h) after the trip's window ends is a state (`read_only_at`), not a job; delete messages and conversations at `purge_after` (trip end + 30 days) unless `legal_hold`; a held thread 30 days after its last report closes | `conversations`, `messages` |
| `job_retention_locations` | at trip end + 30 days: null `trip_stops.point`, `trips.home_pin`, `trips.route_line`, `ride_requests.pickup_point` (labels, campus and distances kept); delete `passenger_requests` 7 days after `needed_at`; delete `route_quotes` older than 1 day; delete unpinned `route_cache` rows unused for 30 days; delete `trip_series` 30 days after `ended_at` (its standing seats go with it); an ended series loses `home_pin` and `route_line` then; a closed request also waits while its trip is still to come or running; a series with a safety-cancelled trip, its seats, and a closed request on such a trip wait until the trip's driver is removed at 12 months (06 §9.11) | `trip_stops`, `trips`, `ride_requests`, `passenger_requests`, `route_quotes`, `route_cache`, `series_bookings`, `trip_series` |
| `job_retention_requests` | delete `declined`, `withdrawn`, `expired`, `cancelled` ride requests after 30 days | `ride_requests` |
| `job_retention_trip_events` | delete `live_sessions` and `arrival_events` at trip end + 30 days unless an open dispute or report references the trip | `live_sessions`, `arrival_events` |
| `job_pseudonymise_history` | at 12 months: set null `trips.driver_id`, `bookings.passenger_id`, `bookings.driver_id`, `bookings.series_booking_id` and the seat's `created_from_request_id` of rows older than 12 months (the standing seats' own retention is `job_retention_standing_seats`, below); delete their `trip_stops`, `trip_changes`, `trip_series_exceptions`; `impact_records` stay (no personal data left) | `trips`, `bookings`, `trip_stops`, `trip_changes` |
| `job_retention_notifications` | `notifications` after 90 days; outbox rows `sent`, `dead`, `cancelled` after 7 days; `push_tokens` unseen for 90 days | `notifications`, `notification_outbox`, `push_tokens` |
| `job_retention_moderation` | closed reports (and their evidence) 12 months after `closed_at`; moderation actions 12 months after the sanction ends; lifted bans' `banned_subjects` rows at once (done by the lift) | `reports`, `moderation_actions`, `banned_subjects` |
| `job_retention_reliability` | reliability events older than 12 months; disputes 12 months after `resolved_at` | `reliability_events`, `disputes` |
| `job_retention_audit` | `audit_log` rows older than 12 months, except money actions, after writing a checkpoint hash (as built: `private.purge_audit_log`, Sat 26 Dec 2026) (an `account.deleted` row also stays while that member still has consent records, Sun 27 Dec 2026); `job_runs` after 90 days | `audit_log`, `job_runs` |
| `job_purge_counters` | `rate_limit_counters` 48 h after their window ends (§6.13.2, amended Fri 13 Nov 2026, B11b cross-check); `idempotency_keys` after 7 days; `wallet_provider_events` after 90 days | private and wallet counters |
| `job_retention_exports` (new) | export objects at `expires_at` (status `expired`), rows 30 days later; `session_sso` rows whose session ended | `data_exports`, `session_sso` |
| `job_retention_reference` (new) | `holidays` older than 2 years; `traffic_api_usage` older than 13 months; `trip_series_exceptions` 12 months after their date; `consents` of deleted members 12 months after deletion; archived `vehicles` 12 months after `archived_at` | reference and consent rows |

*(As built Tue 22 Dec 2026, B43 part 7: `private.job_privacy_retention(p_now)` exists, scheduled `15 0 * * *` UTC as `privacy-retention`, with two sub-steps: `job_retention_exports` (exports, a failed export's row 30 days after its request (the student, 23 Dec 2026), and `session_sso` rows with no `auth.sessions` row and at least an hour old) and `job_purge_counters` (`rate_limit_counters`, `idempotency_keys`; `wallet_provider_events` waits for X6). *(Wed 23 Dec 2026, part 7e: `job_retention_notifications`, `job_retention_moderation` and `job_retention_reliability` join them; a closed report waits while its trip has an open contest or its held chat still exists, a sanction waits while an open report names it, and a settled contest or a mark waits while a report or another contest on its trip is open; once a sanction's report is deleted, `admin_get_user` withholds its actor and reason from every staff member, and `admin_list_audit` leaves out rows naming a deleted report or contest and withholds such decisions (06 R-11); a withdrawn contest is dated from its last change; a lift's row goes with the sanction it lifted.)* *(Wed 23 Dec 2026, part 7d: `job_retention_requests`, `job_retention_locations` and `job_retention_trip_events` join them; periods are counted in hours; a request is dated from `decided_at`, else `expires_at`; a passenger request a pending invite still hangs on waits for the next run; trip events also wait while the trip is boarding or in progress; a trip still `arrived` loses its stop and pickup points, route and `trips.home_pin` like any other.)* *(Thu 24 Dec 2026: `request.decline_cooldown_days` is at most 30, as long as a declined request is kept, and `reliability.window` at most 12, as long as a mark is kept.)* *(Wed 23 Dec 2026, part 7c: `job_pseudonymise_history` joins them, trip end plus 12 Beirut calendar months; it also takes the ids off the trip's ride requests (08 §20.4 "with the booking"), nulls `trips.series_id` (the series names the driver), and leaves a trip whole while it, a seat or a request is unfinished, or any report or contest row, open or closed, names it (06 R-11's party guards read the trip's ids). `impact_records` is not built yet. *(Thu 24 Dec 2026, B37 part 3c: `job_retention_standing_seats` joins them as its own block: an ended standing seat's `pickup_point` goes 720 hours after `ended_at`, the row 12 Beirut calendar months after it, and the bookings that named it lose `series_booking_id` (set null); a live seat is never touched. `job_pseudonymise_history` also takes `series_booking_id` off the bookings it pseudonymises, since the seat names the passenger. The 30-day delete of `trip_series` is the other B43 step, and cascades the seats.)*)* *(Wed 23 Dec 2026, part 7b: `job_retention_chat` joins them. A thread an open report or contest names is kept, held or not; a held one with no report to date the 30 days from is kept.)* The other sub-steps of this table are later parts of B43. Each step runs in its own block and the run writes one `job_runs` row whose error names the failed step and its SQLSTATE only. The hourly `private.job_export_sweep` wakes `export-sweep` and records a wake that could not be queued (no Vault address or secret) as the error `wake: not_configured`, and a file of the bucket over 26 h old that no ready export names as the error `files_overdue` (the function's own answer never reaches `job_runs`).)* *(Part 7f: `job_retention_audit` deletes `job_runs` after 90 days only; the `audit_log` purge and its checkpoint are not built yet, and nothing is 12 months old before late 2027. `job_retention_reference` deletes holidays older than 2 years; `traffic_api_usage` and archived vehicles wait for their tables, and the consents of deleted members belong to account deletion.)*

*As built Thu 24 Dec 2026 (B43; decisions log):* `job_retention_signin_log` deletes `auth.audit_log_entries` rows 30 days (720 hours) old or older, and undated ones (08 §20.7; 01 §14.1). The table is the sign-in service's: nothing on it is granted or changed.

*As built Thu 24 Dec 2026 (B43; decisions log):* the consents of deleted members are not in `job_retention_reference` and not weekly: `job_retention_consents`, a step of the nightly job, deletes them 12 Beirut calendar months after the deletion (§6.1.7). The deletion is dated by the audit row `account.deleted`; without that row, or while the account exists, nothing is deleted. The `audit_log` purge, when built, must keep an `account.deleted` row while that member still has consents.

**Never purged by a job:** `wallet.*` journals, legs, accounts and holds (§10.3), `legal_documents`, `pricing_settings`, the price tables, `vehicle_models`, `impact_records`.

### 10.2 The other jobs (owned by section 03 §6; listed for the table owners)
`trip-tick` (every minute: advance trips, expire requests and pins, reminders T−60 and T−15, contest windows, complete trips, stop expired live sessions), `release-due` (X6), `outbox-sweep`, `auto-close`, `moderation-expiry`, `topup-expiry` (X6), `renewal-funds` (X6), `push-receipts`, `materialise-series` (hourly, with weekly renewals in the same transaction), `ratings-prompt` (X4), `release-blocked-retry` (X6), `wallet-invariants` (X6), `dst-reanchor`, `core-invariants`, `fuel-price-fetch` (X3, section 04). Schedules are UTC; at most 8 jobs run at once and each stays under 10 minutes (Supabase guidance [V, research 12 §5.3]).

### 10.3 Money records
- In every environment we run, the money is fictitious (MockWallet, « MODE TEST ») and `demo:reset` may truncate the `wallet` schema (guarded, §6.12.3).
- In production the licensed partner keeps the authoritative records under its AML duties (≥ 5 years, BD 13790 Annex 6 [V, research 10 §1.3]); our mirror is kept for the period USJ legal sets before go-live (open question 3), and at account deletion only pseudonymised (owner references set null).

---

## 11. Data inventory
- **Source of truth:** `docs/data-inventory.yaml`, one entry per column of every table in `public`, `private` and `wallet` (and per Storage bucket and log source). Section 08 §20.4 is its dossier rendering; the per-table "Inventory" lines of §6 are its summary.
- **Entry format:**
```yaml
- table: public.trips
  column: home_pin
  purpose: matching and the route (the driver's home-side pin)
  sensitivity: L                 # R | M | P | L | S | F | X (§6)
  source: member                 # member | idp | system | derived | admin
  visible_to: [driver, participants, linked_requesters, search_results]
  legal_basis: membership        # membership | consent | legal
  retention: trip_end + 30 days (nulled), row pseudonymised at 12 months
  retention_job: private.job_retention_locations
  on_account_deletion: set_null
  tag: Core
```
- **CI check** (`security/inventory-check.ts`, section 08 T-INV-01): fails if a column exists without an entry, if an entry names a missing column, if a `P`, `L`, `S` or `F` column has no `retention_job`, or if a column granted to `authenticated` is marked `visible_to: [system]`.
- **Campus update (2 Oct 2026), entries that change:** `profiles.badge` and `profile_private.badge_source`: `visible_to: [system, admins_counts]`, no longer granted (S0-19; DQ-6 may drop them); `profiles.faculty_code`: `source: member`, optional, `visible_to: [self, person_card]` (S0-20); `campuses.aliases` (new) and `campuses.geofence` (now nullable): reference, **R**. Retention is unchanged for all of them. *(Identity rules, Fri 2 Oct 2026: S0-37 keeps both columns, so DQ-6 no longer drops them.)*
- **Identity rules (Fri 2 Oct 2026), the Verified mark (a stored milestone since S0-38, the same day):** `profiles.verified_at` has its own entry: purpose "the Verified milestone: when the member first completed a ride or a drive", sensitivity **P** (the date reaches staff only, like `badge`), `source: system`, `visible_to: [admins]` (no app read returns it; the member's own data export, `svc.export_account`, carries it as their right of access requires, section 08 §20.4, §20.10 [I]), legal basis membership, `retention: account lifetime` (no input of any retention job, so it survives the 12-month pseudonymisation of the trip that earned it), `retention_job: svc.delete_account` (it goes only with the account), `on_account_deletion: delete`, tag Core. The boolean derived from it, `verified`, is not a column: it reaches `self` and the ride context through the reads of §7.1 (**M**, like the name). Section 08 §20.4 lists both in the dossier. *(S0-35's "derived, not a column, so it adds no inventory entry", with its staff-only reason from `private.verified_state`, is withdrawn by S0-38.)*
- **Deliberately not collected** (section 08 §20.5): date of birth; national ID; driving-licence or insurance documents or numbers (attestations only); phone numbers; gender; health or accessibility needs; contacts; the photo library beyond the one photo picked; background location; live positions at rest; advertising or device identifiers; analytics events.

---

## 12. pgTAP persona × table × operation matrix (outline)
Section 08 §7 owns the harness (`security/rls-matrix.yaml` → `security/rls-gen.ts` → `supabase/tests/rls/<table>.test.sql`, the canary, the coverage checks, the CI gate). This section supplies the expected results per table. Personas are section 08 §7.1's, plus two this model needs.

### 12.1 Personas and fixtures (fixed UUIDs in `supabase/tests/fixtures/personas.sql`, shared with the demo seed, §14.3)
| Persona | Demo name (§14.3) | State |
|---|---|---|
| `anon` | — | no session |
| `U-DRV` | Karim Haddad (student; a teacher before the verifier fix of 2 Oct 2026, S0-18) | driver of **T1** (to CST, `scheduled`, tomorrow 07:30, 3 seats), of **T2** *(added, campus update)* (to CSM, `scheduled`, in two days 07:30, no request or booking), of series **S1**, of past trip **T0** (`completed`, arrived 3 days ago, with U-PAST's and U-SUS's `completed` bookings), of past trip **T3** *(added, identity rules)* (to CST, 7 days ago, `completed`, U-ACC's `completed` booking **B3**) and of past trip **T4** *(added, identity rules)* (to CST, 2 days ago, `completed`, its only booking U-PAST's `no_show` **B4**); owns vehicle **V1**; blocked `U-BLK`. **Verified** (S0-35, a milestone since S0-38): `verified_at` = T3's `completed_at`, his first completed drive with a completed booking (T0 qualifies too; T4 alone would not count, its only booking being a no-show) |
| `U-ACC` | Maya Khoury (student) | `confirmed` booking **B1** on T1, standing booking **SB1** on S1, conversation **C1** with U-DRV; filed report **RP1** on C1; `completed` booking **B3** *(added, identity rules)* on T3. **Verified** (`verified_at` = B3's `completed_at`) |
| `U-REQ` | Jad Tannous (student) | pending request **RQ1** on T1. **Not verified**: no completed trip, the new member of the fixtures and the demo (S0-38) |
| `U-INV` | Rana Nassar (student) | owner of pin **R1**; pending invite **IV1** from U-DRV on T1 |
| `U-PIN` | Nour Salameh (PSG) | owner of pin **R2** matching T1, no link to U-DRV |
| `U-UNR` | Elie Karam (student) | active member, no link |
| `U-BLK` | Ziad Hayek (student) | blocked by U-DRV; owner of pin **R3** matching T1 |
| `U-SUS` | Tarek Daher (student) | suspended 7 days (action **MA1**, dated after T0); a past booking on T0 (`completed`, identity rules). **Verified** (`verified_at` = his T0 booking's `completed_at`; the suspension MA1 removes nothing, S0-38), though no other member sees him while he is suspended |
| `U-PAST` | Léa Azar (student) | `completed` booking on T0 (arrived 3 days ago), conversation **C0** (read-only); then the `no_show` booking **B4** *(added, identity rules)* on T4, whose mark **RE1** *(added)* (`no_show`, role `passenger`) is `confirmed` (the 24 h window closed without a contest). **Verified** (`verified_at` = her T0 booking's `completed_at`): the confirmed no-show RE1 on T4 does not remove it (S0-38); it counts only in the X4 reliability counts |
| `U-CXL` | Hadi Maalouf (teacher) | booking on T1 `cancelled_by_passenger` 1 h ago |
| `U-NEW` *(added)* | Yara Rizk (student) | signed in, not onboarded (no 18+ attestation yet) |
| `U-BAN` *(added)* | Omar Zein (PSG) | banned (action **MA2**, `banned_subjects` row) |
| `MOD` | Lina Fares (teacher) | moderator, assigned RP1 |
| `ADM` | Joseph Chahine (PSG) | admin |
| `svc` | — | `service_role`, only for `svc.*` tests |

**Verified in the fixtures (identity rules, Fri 2 Oct 2026; §5.5, S0-35; a stored milestone since S0-38):** `personas.sql` inserts the past rows as section 03's transitions would leave them, then calls `private.mark_verified` for each qualifying completion, oldest first, at its instant: U-DRV, U-ACC, U-PAST and U-SUS have the mark (no confirmed no-show or sanction removes it); every other persona has `verified_at` null, having no completed trip (U-REQ Jad Tannous, the new member the tests and the demo use, and U-INV, U-PIN, U-UNR, U-BLK, U-CXL, U-NEW, U-BAN, MOD, ADM). The added rows change no cell of §12.2: B3 and B4 are each the only booking of their trip, so they create no new co-passenger link, and U-ACC and U-PAST were already in U-DRV's ride context.

- *As built Sat 28 Nov 2026 (B33 part 1a, review round 2; DM-7; decisions log):* T2 is no longer without a booking: `personas.sql` adds U-BLK's booking on T2, confirmed 2 days ago and `cancelled_by_driver` 2 h ago, booked before U-DRV blocked U-BLK, so that across the block neither member reads it (§6.4.5 as built). It is cancelled, so T2 still has no live booking and no request, and no cell of §12.2 changes.

### 12.2 Direct SELECT expectations (✅ row returned · ❌ no row or permission denied · ◐ row returned, restricted columns denied)
| Table (fixture row) | anon | DRV | ACC | REQ | INV | PIN | UNR | BLK | SUS | PAST | CXL | NEW | BAN | MOD | ADM |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `profiles` (U-DRV) | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `profiles` (U-ACC) | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `profile_private` (U-DRV) | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `trips` (T1) | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `trip_stops` (T1) | ❌ | ◐ | ◐ | ◐ | ◐ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `trip_series` (S1) | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `passenger_requests` (R1) | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `passenger_requests` (R2, R3) | ❌ | ❌ | ❌ | ❌ | ❌ | R2 ✅ | ❌ | R3 ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `ride_requests` (RQ1) | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `bookings` (B1) | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `conversations`, `messages` (C1) | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `vehicles` (V1) | ❌ | ✅ | ◐ | ◐ | ◐ | ❌ | ❌ | ❌ | ❌ | ◐ | ◐ | ❌ | ❌ | ❌ | ❌ |
| `blocks` (DRV → BLK) | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `reports` (RP1) | ❌ | ❌ | ◐ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `moderation_actions` (MA1) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ◐ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `live_sessions` (active on T1) | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `arrival_events` (T0, trip level) | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `push_tokens` (own) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| reference tables, `app_settings` (`member` row) | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `app_settings` (`staff` row), pending `fuel_prices` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| every `private.*` and `wallet.*` table | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

*Amended Sat 28 Nov 2026 (B31 part 1a, review round 2; decisions log):* the `trip_stops` (T1) row's REQ and INV cells read ❌: a requester or invitee reads no stop row (§6.3.4), and the matrix cell `t1_ends` is U-DRV's alone until B33 adds ACC.

Notes: `trip_stops` ◐ = `owner_id` and `booking_id` denied; `vehicles` ◐ = `plate` denied; `reports` ◐ = evidence and staff columns denied; `moderation_actions` ◐ = `reason` and `moderator_id` denied. U-SUS keeps its own rows (T0 arrival row as a past passenger) but loses every social branch. MOD and ADM see only their own rows directly (DM-9); their reads are tested in the RPC matrix.

### 12.3 Other rows of the matrix
| Family | Rule |
|---|---|
| **Writes** | `insert`, `update`, `delete` on every table in `public`, `private`, `wallet` as every persona → `42501` (the `defaults.deny_writes` line of section 08 §7.2) |
| **Columns** | every non-granted column (§6) selected explicitly → `42501`, including `profiles.badge`, `profile_private.badge_source` (S0-19) and `profiles.verified_at` (S0-38) for every persona, the owner included |
| **RPC authorisation** | section 08's `rpc-matrix.yaml`; this model adds: `search_trips` never returns T1 to U-BLK, returns `account_inactive` to U-SUS, U-NEW and U-BAN; `search_passenger_requests(T1)` returns R1 and R2 to U-DRV, never R3; `get_trip(T1)` returns names on stops to U-DRV and U-ACC only; `get_person_card(U-ACC)` returns `not_found` to U-REQ and U-UNR; `get_trip_vehicle(T1)` returns the full plate to U-ACC, no plate to U-REQ (X1-2); `get_public_config()` is the only function `anon` can execute. Campus update (2 Oct 2026): `search_trips` for CST at T1's time returns T1 and never T2, and for CSM at T2's time returns T2 and never T1; `search_passenger_requests(T2)` returns none of R1, R2, R3 (all CST pins); `search_trips`, `search_passenger_requests` and `get_person_card` never return a `badge` key, and the search results carry no faculty; `publish_trip` and `create_passenger_request` on an inactive campus are refused; `get_my_recent_campuses()` returns CST and CSM to U-DRV, only CST to U-ACC, and nothing to U-UNR |
| **Verified mark** (identity rules, Fri 2 Oct 2026; S0-35, a milestone since S0-38; §5.5, section 03 DL-19 and T-VER-*) | `private.is_verified`, called as the owner: U-DRV, U-ACC, U-PAST and U-SUS → true (each has a completed trip; Léa Azar's confirmed no-show RE1 and Tarek Daher's suspension MA1 remove nothing); U-REQ, U-INV, U-UNR and U-NEW → false (no completed trip). Through the reads: `search_trips` for CST at T1's time, as U-UNR, returns T1 with the driver's `verified = true`; `search_passenger_requests(T1)` as U-DRV returns R1 and R2 with `verified = false`; `get_trip(T1)` gives U-ACC the driver with `verified = true` and gives U-DRV Maya's stop with `verified = true`; `get_person_card(U-PAST)` and `get_person_card(U-REQ)` as U-DRV return `verified = true` and `false` with the same set of keys; `list_ride_requests` as U-DRV returns RQ1 (Jad Tannous) with `verified = false`; `list_conversations` as U-DRV returns C1 (Maya Khoury) and C0 (Léa Azar) both with `true`; `get_my_profile` returns `verified = true` to U-PAST and `false` to U-REQ. No member response carries any other key about the mark (no date, reason or event); `profiles.verified_at` selected as any persona → `42501` (Columns row); `authenticated` cannot execute `private.is_verified` or `private.mark_verified` (T-FN-2); `verified_at` is the only column about the mark, and only `private.mark_verified` writes it |
| **Realtime** | `trip:<T1>` receive: DRV, ACC; `conversation:<C1>` receive: DRV, ACC; `live:<L1>` receive: ACC, send: DRV; `user:<x>` only x; MOD and ADM: none; after a roster change and after a block (supabase-js integration test, section 08 §7.4) |
| **Structure** | T-RLS-1 RLS enabled on every table of `public`, `private`, `wallet`; T-GRANT-1 anon's object list; T-GRANT-2 no DML privilege for `anon`/`authenticated`; T-GRANT-3 `service_role` has no table privilege; T-FN-1 every SECURITY DEFINER function has `search_path = ''`; T-FN-2 `authenticated` may execute only `public` RPCs and `private.rls_*`; T-GEO-1 no geo or `lat%`/`lng%`/`lon%`/`coord%` column in `live_sessions`, `arrival_events` (research 12 P-25) |
| **Integrity** | T-APPEND-1 every append-only table rejects `update`/`delete` (even as owner without `cousj.retention_job`); T-LEDGER-1 an unbalanced journal fails at commit; T-LEDGER-2 an overdraft fails; T-LEDGER-3 two concurrent holds on US$3.00 for two US$1.65 seats → one succeeds; T-TRANS-* every §9 edge allowed and a sample of others refused; T-EVID-1 `{"lat": 33.86}`, `{"app_version": "33.8612,35.5621"}` and `{"dwell_s": 33.8612}` → `23514` |
| **Equivalence** | T-EQ-* for every card- or trip-returning RPC: its rows ⊆ what the helpers allow, per persona |
| **Retention** | T-RET-* (section 08 §20.7): back-dated fixtures, `p_now`, counts; a held item survives; a second run changes nothing |
| **Staff** | T-STAFF-1 MOD and ADM direct selects return only their own rows; T-META-1 editing `user_metadata` changes nothing |

---

## 13. Migration strategy

### 13.1 Rules
1. **Supabase CLI migrations** in `supabase/migrations/<14-digit timestamp>_<step-id>_<name>.sql`, tests in `supabase/tests/<area>/*.test.sql`, run by `supabase test db` [V, research 12 §5.7]. One PR per step: the tests first (red), then the migration (green), with the real test output in the PR (APP-CONCEPT §2 workflow).
2. **Forward-only.** A merged migration is never edited. A fix is a new migration.
3. **Everything for a table in one migration:** DDL, constraints, indexes, `enable row level security`, policies, column grants, triggers, `comment on` lines pointing to the inventory entry.
4. **Enum values** are added in their own migration (`alter type … add value`), before the migration that uses them.
5. **Destructive changes** (drop, rename, type narrowing) use expand → backfill → contract across two PRs, are titled `[DESTRUCTIVE]`, and are read line by line with the student with the security-critical ones (APP-CONCEPT §2: sign-in, database rules, wallet).
6. **Backfills** run in their own migration, batched (≤ 5,000 rows per statement) with `set local lock_timeout = '5s'`.
7. **Jobs** are created by migrations with `cron.schedule(name, schedule, $$select private.job_x(now())$$)` and call only `private.job_*` functions [I].
8. **Generated artefacts** in CI: the ERD (schema dump → diagram), the dossier tables from `rls-matrix.yaml` and `data-inventory.yaml`, and the TypeScript types.

### 13.2 The baseline migration (P1, first)
```sql
create schema if not exists private;
create schema if not exists svc;
revoke all on schema private, svc from public;
grant usage on schema private to authenticated;        -- for the private.rls_* helpers only
grant usage on schema svc to service_role;
-- DM-3: behave the same whatever the platform defaults are
alter default privileges in schema public revoke all on tables    from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public, private, svc revoke execute on functions from public, anon, authenticated;
revoke all on all tables in schema public from anon, authenticated, service_role;
create extension if not exists postgis with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
-- Amended Sun 18 Oct 2026 (B03a, proven by pgTAP): Postgres grants EXECUTE on new functions to PUBLIC by a
-- global default that a per-schema default cannot revoke, so the global default is revoked too, after the
-- extensions (whose functions keep their PUBLIC grant):
alter default privileges revoke execute on functions from public;
-- Amended Thu 12 Nov 2026 (B10 pass 2, in the B10 migration): service_role executes svc.* only (§1.3), but the
-- platform's default gave it EXECUTE on every new function in public, so that default is revoked too:
alter default privileges for role postgres in schema public, private revoke execute on functions from service_role;
-- then: the check helpers (§1.4), private.touch_updated_at(), private.forbid_update_delete(),
-- private.check_transition(), the P1 enums, app_settings, audit_log, job_runs
```

### 13.3 Order of the data-model steps
| Step | Migration(s) | Tables and objects | Depends on |
|---|---|---|---|
| P1-DB-1 | baseline (build step B03) | schemas, grants, extensions, helpers, P1 enums, `app_settings` with its public rows, `get_public_config()`, `private.audit_log` + `private.audit()`, `private.job_runs` | — |
| P1-DB-2 | identity | `faculties`, `profiles`, `profile_private`, `private.identity_links`, `private.session_sso`, `user_roles`, the auth hooks (section 08 §5.5) in build step B09; then `attestations`, `consents`, `legal_documents` and **`blocks`** (moved here from Core-DB-4 by the critic pass, so `private.block_set` and `is_blocked_between`, which are `language sql` and validated at creation, can exist before `search_trips`) in B11. `get_public_config()` is in the baseline (P1-DB-1, B03) so the app's boot can read it from B08 on | P1-DB-1 |
| P1-DB-3 | places and routing | `campuses`, `places`, `private.route_cache`; **`private.route_quotes`** with `trip_id` as a plain uuid (B15); its FK to `trips` is added by Core-DB-1 (B28) *(as built Sat 28 Nov 2026: B15's slice was built after B28's tables, so the FK came with the table; BUILD-STEPS §0)* | P1-DB-1 |
| P1-DB-4 | notifications rail | `notifications`, `private.notification_outbox`, `push_tokens`, `private.idempotency_keys`, `private.rate_limit_counters`, the `user:` Realtime branch | P1-DB-2 |
| Core-DB-1 | trips | `holidays` (B23), `trip_series`, `trip_series_exceptions`, `trips`, `trip_stops`, `trip_changes`, the FK `route_quotes.trip_id → trips` *(as built Sat 28 Nov 2026: B15's slice was built after B28's tables, so the FK came with the table; BUILD-STEPS §0)*, the `trip:` Realtime branch | P1-DB-3 |
| Core-DB-2 | matching and bookings | `passenger_requests`, `ride_requests`, `series_bookings`, `bookings`. **Forward references (critic pass):** `private.in_ride_context` ships in B09 with only its "self" branch; B31 adds branch (1) pending requests, B33 branch (3) bookings, B35 branch (2) conversations, each with `create or replace` and its matrix rows; `search_trips` gains E9 in B31 and E10 in B33; `profiles.verified_at` and `private.is_verified` (§5.5, identity rules) already exist from build step B26 (with `get_person_card` and `get_my_profile`, the first callers; no stub since S0-38: the reader is complete and returns false for everyone until a completion writes the column), and `search_trips` calls it | Core-DB-1 |
| Core-DB-3 | chat | `conversations`, `messages`, the `conversation:` Realtime branch | Core-DB-2 |
| Core-DB-4 | safety | `reports`, `moderation_actions`, `private.banned_subjects` (`blocks` already exists from P1-DB-2; the block RPCs come here); then section 03's T-VER-6 (no moderation action clears the Verified milestone; S0-38, build step B40) | Core-DB-3 |
| Core-DB-5 | reliability, the trip-day timeline and live location | `reliability_events`, `disputes`, `arrival_events`; `private.mark_verified` (§5.5, S0-38) with the first completion transitions (BK-6 and TR-8 in build step B38; BK-14 when `admin_resolve_dispute` ships in B42) and section 03's T-VER tests as its §8.10 schedules them; then (S0-58) `trips.driver_started_at`, `live_sessions`, `live_end_reason`, `private.rls_can_watch_live` / `rls_can_send_live` and the `live:` Realtime branch in build step B38a, and `arrival_source` value `geofence`, `late_status`, `reliability_kind` value `late_arrival`, `dispute_subject` value `late_arrival`, `trips.late_status/late_by_s` and `bookings.late_by_s` in B38c. As built (B38 part 1c, Wed 9 Dec 2026): `arrival_flag` ships with `arrival_events` in B38, since `report_arrival` stores `too_early` (03 §3.9); `private.rls_trip_passenger` ships without `awaiting_funds`, which X6 adds to `booking_status` and re-creates it with; `arrival_events` ships without `late_by_s` and with its `kind` and `source` lists narrowed to B38's writers, which B38c and B42 widen | Core-DB-2 |
| Core-DB-6 | privacy | `data_exports`, the `exports` bucket, the retention job and its sub-steps | all Core |
| X1-DB | photo and car | `vehicle_models` (+ CSV seed), `vehicles`, the `avatars` bucket, `profiles.avatar_path`, `trips/trip_series.vehicle_id` (*designed Tue 15 Dec 2026 (B56, the X1 design pass): `docs/design/review-log.md` X1-1 to X1-10*) | Core |
| X2-DB | traffic provider (amended Thu 8 Oct 2026, S0-58: live location and late arrival moved to Core-DB-5) | `private.traffic_api_usage` | Core, X1 |
| X3-DB | pricing and Impact USJ | `fuel_prices`, `electricity_prices`, `fx_rates`, `pricing_settings`, `impact_records`, `private.impact_totals`, the pricing columns on `trips`, `trip_series`, `ride_requests`, `bookings`, `route_quotes`, `vehicles.review_*`, `profile_private.commute_counterfactual`, the `fuel-snapshots` bucket | X1 |
| X4-DB | ratings | `ratings`, `profile_private.rating_avg/rating_count`, `report_source` value `rating` | Core |
| X5-DB | Urgence | the `urgence.numbers` settings row, `report_source` value `urgence` | P1 |
| X6-DB | wallet | schema `wallet` and its eight v1 tables (`wallet_recon_exceptions` is go-live only), `booking_status` value `awaiting_funds`, `dispute_subject` value `payment`, `series_bookings.consecutive_unfunded` | X3 |
| X7-DB | comforts | `saved_searches`, `notification_preferences`, `conversation_members`, `instant_booking` columns (designed with X7; *designed Tue 15 Dec 2026 (B89, the X7 design pass): `docs/design/review-log.md` X7-1 to X7-4, the columns, keys and policies each step builds*) | Core |

### 13.4 Checks on every migration PR (the CI `db` job, section 08 §7.6)
1. `supabase db reset` from zero, reference seed included.
2. `supabase test db`: **the whole suite**, so every earlier step is a regression test.
3. Splinter (the advisors' SQL): 0 ERROR; every WARN fixed or listed with a reason in `security/splinter-allow.yaml` (for example lint 0029 for each intended client RPC, which checks its caller inside [V, advisors doc]).
4. Matrix coverage and inventory checks (section 08 §7.5, §11 here).
5. **Compatibility:** `supabase gen types typescript --local` must equal the committed `packages/api-client/src/database.types.ts` (the app and the console compile against it); a PR that changes a type used by the app updates both in the same PR.
6. **Upgrade test:** restore the previous release's schema and demo seed snapshot, apply the new migrations, rerun the suite (catches migrations that pass only on an empty database).
7. **Self-host parity** (nightly, section 01 `stack-parity`): the same migrations on the pinned compose Postgres image.

---

## 14. Seed data design

### 14.1 Two layers
| Layer | File | Environments | Content |
|---|---|---|---|
| Reference | `supabase/seed.sql` (and CSVs under `supabase/seed/`) *(as built Tue 22 Dec 2026, B23: `campuses` and `holidays` are inserted by the migration `20261222160000_b23_reference_rows.sql`, with `on conflict do nothing`, because `seed.sql` is loaded only by `supabase db reset` and never reached a deployed host; `seed.sql` keeps no rows. Staging had no campus until then. As built Thu 24 Dec 2026: `faculties` too, by `20261223080000_b23_faculty_rows.sql`.)* *(As built Sat 26 Dec 2026, B15: the public places of §14.4 are inserted by the migration `20261225351500_b15_reference_places.sql`, so production has them; a place added later needs a new migration and a moved one an update by id together with a change to `tools/checks/place-seed.test.ts`, which holds the rows. Four towns take their OpenStreetMap nodes on a new host; `20261225353700_b15_town_points.sql` also moves Jdeideh, Beit Mery and Mansourieh on a host that held the earlier points. Zouk Mosbeh on a seeded host, and the demo trips' points for Zouk Mosbeh and Mansourieh, stay (`corrected` in `demo-places.json`): a seeded request would break its driver's promise from the first node, and the second is under 1 km from CST. Loading the demo data moves Zouk Mosbeh back from its node to that earlier point (`kept`), so the demo's pin there is still named after the town. The other demo-layer points stay approximate, under 1 km where OpenStreetMap has a node of that name.)* | every environment, production included | `faculties`, `campuses` (campus update, 2 Oct 2026: the 9 rows of the table below, **all active**, S0-30 and campuses.md Q2), `places` (about 50), `holidays` 2026–27 (section 03 §3.2 list, lunar dates `confirmed = false`), `app_settings` defaults, `legal_documents` v1, and from their extras `vehicle_models` (X1, from `tools/build_vehicle_models.py`), `pricing_settings` v1, the approved IPT fuel table of Fri 25 Sep 2026 (95 = 2,845,000 · 98 = 2,863,000 · diesel = 2,771,000 LBP per 20 L), the BDL rate 89,500 LBP/US$ and the August 2026 generator tariff (48,241 / 53,065 LBP/kWh), each with its source URL (X3, section 04 §7.7) |
| Demo | `scripts/seed/seed.ts` + `seed/personas.json` | local, CI, staging only *(Corrected Sat 26 Dec 2026, B15: the reference migration of the row above now loads these places too, so a production database has them.)* | people, identities, trips, requests, bookings, chats, safety, marks, ratings, wallet *(as built Tue 22 Dec 2026, DS-11: the demo layer also loads 21 public common spots into `places`, one for each named point its trips use, with fixed ids and `where not exists`, so the staging wipe, which keeps `places`, never meets a duplicate. The reference layer's own `places` rows (about 50, real OSM coordinates) are still not built, and its migration must retire or absorb these 21 demo rows, since the match is on exact id or name. As built Thu 24 Dec 2026, B23: the demo layer now loads 51 spots, the 21 above plus 30 public places from `supabase/seed/demo-places.json` (OpenStreetMap points, ODbL), so that migration must absorb 51 rows, and until it exists a production database has no seeded places.)* *(Sun 27 Dec 2026, B94: the demo layer also loads the town and village names of `supabase/seed/localities.json` into `private.place_names`, which only the place-name search reads, and leaves out a town that a place within 3 km already names (spelling differences aside). Known limit: a production database gets none until they move to the reference layer.)* |

**The `campuses` seed (campus update, 2 Oct 2026).** From `ui-design/docs/design/campuses.md` §1 and `campuses.json` (researched 2 Oct 2026; map data © OpenStreetMap contributors, ODbL). `location` = the ref point (not a gate, Q1); `geofence` = the OSM outline (the way named) or null, so section 04's 300 m circle applies (Q9). Every row `active = true`; `sort` = the row number.

| `sort` | `code` | `short_name` | Area | `location` (lat, lon) | Point is | `geofence` | Confidence |
|---|---|---|---|---|---|---|---|
| 1 | `CSM` | CSM Medical Sciences | Beirut, Achrafieh, Rue de Damas | 33.8826257, 35.5120021 | OSM named point (node 6892863285) | OSM outline (way 1222228730) | high |
| 2 | `CFDSS` | CFDSS Huvelin | Beirut, Mar Mikhael, Rue Huvelin | 33.890227, 35.508482 | USJ Live-map pin | null (not in OSM) | medium |
| 3 | `CST` | CST Mar Roukoz | Mar Roukoz, Dekwaneh / Mkalles (Metn) | 33.8653638, 35.5635492 | OSM outline centroid | OSM outline (way 286252334) | high |
| 4 | `CSH` | CSH Humanities | Beirut, Ras El Nabaa, Rue de Damas | 33.8809995, 35.5116344 | OSM outline centroid | OSM outline (way 1222228733) | high |
| 5 | `CIS` | CIS Innovation & Sport | Beirut, Adliyeh, Rue de Damas | 33.8801981, 35.5144745 | OSM outline centroid (OSM mis-names it) | OSM outline (way 655199183) | medium |
| 6 | `CLN` | CLN Ras Maska | Ras Maska, Koura, near Tripoli | 34.401024, 35.830723 | USJ Live-map pin (Q8) | null (not in OSM) | medium |
| 7 | `CLS` | CLS Bramieh, Saida | Bramieh, Saida | 33.5707822, 35.3965499 | OSM outline centroid | OSM outline (way 1444813408) | high |
| 8 | `CZB` | CZB Hazerta, Zahle | Hazerta, Zahlé | 33.8577297, 35.8838517 | OSM building centroid (Q7) | null (building only) | medium |
| 9 | `CZB-TAA` | CZB Taanayel | Taanaïl, Zahlé district | 33.7981015, 35.8703168 | **proxy** OSM point (Taanayel farm, node 4515343345); replace before launch (Q4) | null (not in OSM) | low |

`name` and `address` come from the same file (English name; the 2025-26 catalogue address); `aliases` is `{CSS}` for CFDSS and empty elsewhere (Q10). No `campus_gate` place is seeded: no gate is confirmed (Q1); the gate OSM maps at CLS (node 13256943960) is a hint only and is not seeded. Left out on purpose: Campus Charles Corm (Q3), Hôtel-Dieu de France (Q6), USJ Dubai, the Rectorat, the Jesuit quarter and Berytech (campuses.md §3).

### 14.2 Rules
- **Refuses production:** the script aborts unless `app.env in ('local','ci','staging')` and the target URL matches the configured non-production hosts (research 05 §8.2 pattern).
- **Deterministic:** `faker.seed(20270118)`; fixed UUIDs from `seed/personas.json`, shared with the Keycloak realm export and the pgTAP fixtures (§12.1). *Amended Thu 22 Oct 2026 (B07):* the list is `packages/test-fixtures/personas.json` (the file B10's drift test names), with the 26 generated members' names fixed there, so the realm, the seed and the tests read one file; each persona has a Keycloak user id (`sub`, GoTrue's `provider_id`) and an `oid`.
- **Relative dates:** every time is computed from the moment of `demo:reset` (next Monday, tomorrow 07:30, three days ago), so the 7-day horizon, the reminders and the contest windows behave; in the demo seed, T1 takes the first day after the reset that is not a Monday and T2 the first such day after T1 (since Sun 27 Dec 2026 T1 leaves at 07:05, not 07:30, so its promise holds on the real routes: demo script §8.1 (6)), so neither meets the Monday trip the demo publishes, and any occurrence of Karim's series that overlaps T1, T2 or his trip today is a `conflict_skip` row, as materialisation makes it (03 §3.2; demo script §8.1 (5)); `demo:reset` < 30 s.
- **Identities:** Keycloak realm `usj-dev` users with `custom_claims {tid: <demo tenant>, oid, roles}`; e-mails `<first>.<last>@net.demo.usj.test` for students and `<first>.<last>@demo.usj.test` for teachers and PSG (reserved `.test` TLD; the two domains exercise the DQ-4 badge rule); the seed creates `auth.users`, `auth.identities` (provider `keycloak`, `provider_id` = the Keycloak `sub`) and the app rows, so the first real SSO sign-in lands on the seeded account [U: spike S-SEED-1 confirms GoTrue matches an existing identity on provider + `provider_id`]. The staging Entra test directory gets the same personas, created by the student.
- **No real data:** names from research 05 §8.1's Lebanese lists, checked against a denylist of public families; plates with the sentinel letter `X` (`X 90412`); no phone numbers; avatars are initials; every seeded profile has `is_demo = true`; the gitleaks rules of research 05 §8.3 guard `seed/` and `fixtures/`.

### 14.3 People (40)
| Group | Count | Of which drivers | Notes |
|---|---|---|---|
| Students | 24 | 8 | faculties on several campuses (CST, the four Beirut campuses and the regional ones); every onboarded member has a faculty and a home campus (S0-124b, S0-141: required to finish first run); Yara Rizk, not onboarded, has neither |
| Teachers | 10 | 6 | |
| PSG staff | 6 | 2 | faculty field, when set, = a service (e.g. STI, Facilities) |
| **Total** | **40** | **16** | 2 staff among them: **Joseph Chahine** (PSG, admin, implies moderator) and **Lina Fares** (teacher, moderator) |

Named personas (the pgTAP codes of §12.1 and the demo script of PLAN §2.4): **Karim Haddad** (student, driver, Kia Picanto 1.2 AT 2021, Grey, series Tue–Fri 07:20 Kaslik → CST (07:25 until Sun 27 Dec 2026; his Monday commute is published live in the demo, demo script §8.1 (1)) and 17:30 back, Monday to Friday), **Maya Khoury** (student, passenger at « Kaslik exit », wallet at US$0 for the top-up scene), **Rana Nassar** (student, a Wednesday 17:30 from-CST pin), Jad Tannous, Nour Salameh, Elie Karam, Ziad Hayek (blocked by Karim), Tarek Daher (suspended 7 days), Léa Azar, Hadi Maalouf, Yara Rizk (not onboarded), Omar Zein (banned), plus 26 generated members. The seed and the tests keep the mix of students, teachers and PSG (S0-18); mock-ups, screenshots and personas shown to people use students only, and no screen shows anyone's badge (S0-19). **Demo-facing personas** (the only ones on app mock-ups, accessibility examples and demo scenes; all students): Karim Haddad (the driver), Maya Khoury, Rana Nassar, Jad Tannous, Elie Karam, Ziad Hayek, Tarek Daher, Léa Azar and Yara Rizk. **Test-only personas** (seed and pgTAP, kept off mock-ups): Nour Salameh (PSG), Hadi Maalouf (teacher), Omar Zein (PSG). The console staff, Joseph Chahine (PSG, admin) and Lina Fares (teacher, moderator), appear on console mock-ups by name only (DQ-10). **The Verified mark in the demo** (identity rules, Fri 2 Oct 2026; S0-35, §5.5; a stored milestone since S0-38): after inserting the past trips and bookings, the seed calls `private.mark_verified` for each seeded completed booking and each seeded completed drive with at least one completed booking, oldest first, at its completion instant, exactly as the transitions would have. The mark shows for **Karim Haddad** (he drove T0 and T3, each with a completed booking), **Maya Khoury** (her completed booking B3 on T3) and **Léa Azar** (her completed T0 booking; her later confirmed no-show RE1 on T4 does not remove it, S0-38), and for Tarek Daher too (completed T0; his suspension MA1 removes nothing, though nobody sees him while he is suspended); it does not show for the new member **Jad Tannous** (his request RQ1 is the one Karim sees without a mark), nor for Rana Nassar, Elie Karam, Ziad Hayek and Yara Rizk (no completed trip yet). Some generated drivers have a completed drive with a completed booking and show it; at least one generated driver with an upcoming CST morning trip has no completed drive, so a CST morning search shows a driver with the mark and one without (05 `find-01`); in the demo seed he drives to CST next Monday, with a promise between 07:35 and 08:35 that his estimate with traffic meets, on a route past Kaslik exit, so Maya Khoury's Monday search lists him under Karim (demo script §8.2 (1)). *(Verifier fix, Fri 2 Oct 2026: Karim was "Dr Karim Haddad (teacher)"; he is now a student so the demo driver meets S0-18. His e-mail follows the student domain rule of §14.2. The group counts above are unchanged: the generated members fill the teacher slot he left.)*

### 14.4 Places, cars, trips
- **Places (≈ 50)** across Kesrouan (Kaslik exit, Jounieh centre, Zouk Mosbeh, Ghazir, Adma, Sahel Alma, Haret Sakher), Metn (Dbayeh exit, Antelias square, Jal el Dib, Zalka, Bsalim, Mansourieh, Fanar, Broummana, Beit Mery, Rabieh, Jdeideh, Sin el Fil, Dekwaneh, Mkalles roundabout, Bikfaya) and Beirut/Baabda (Achrafieh–Sassine, Sodeco, Mar Mikhael, Badaro, Furn el Chebbak, Hazmieh, Baabda), and, for the regional campuses (campus update, 2 Oct 2026), about 3 each around Tripoli and Koura (CLN), Saida (CLS) and Zahlé (CZB, CZB-TAA) [I]; no `campus_gate` rows until USJ names the gates (campuses.md Q1); coordinates taken from OSM when the seed is built [I]; routes from each place to the campuses of its own region, and back, precomputed into `route_cache` (`pinned`) [I].
- **Home points (S0-124b; the owner-only row 02 defines with its build step):** Karim Haddad's and Maya Khoury's at Kaslik exit, so the demo's start and pickup are pre-filled (demo script §8.2 (5)).⏎- **Cars (X1, 16):** Picanto (Karim; Grey, a sentinel `X` plate), Land Cruiser 5.7, Corolla, Sunny (alias of Versa), Tucson, Sportage, Yaris, i10, Prius (hybrid), Model 3 (EV), Hilux 2.7, Camry, Rio, Elantra, CR-V, a Jetour (category fallback, `pending` review).
- **Trips (60):**

| Kind | Count | Detail |
|---|---|---|
| Series occurrences in the 7-day horizon | 34 | 8 series: 5 to a campus (CST 2, among them Karim's S1; CSM, CSH (from Kesrouan, on Wednesdays, at CSH by about 08:00), CFDSS 1 each; 06:45–08:15, `latest_arrival_time` 20–40 min later; 45 min for Karim's S1 since Sun 27 Dec 2026, demo script §8.1 (6)), 3 from a campus (CST, Karim's 17:30 return; CIS; CLS; 15:30–18:30) |
| One-off upcoming | 16 | at least one to or from each of the 9 campuses (campus update, 2 Oct 2026), including 3 cancelled (one **late** driver cancellation with a short reason), 1 full, T2 (Karim, to CSM) and Karim's trip today (Kaslik exit → CST, departing at the reset + 8 min (the phone flows ask for + 3 min 40 s), promise + 55 min (50 until Sun 27 Dec 2026), 3 seats, with Maya Khoury's confirmed booking; demo script §8.1 (3)); none of them leaves CST on a Wednesday between 12:30 and 13:30 towards Dbayeh exit (demo script §8.2 (3)) |
| Past | 10 | the last 7 days: 8 `completed` (T0, T3 and T4 among them, all Karim's; identity rules, 2 Oct 2026; one of the others goes to CST 2 days ago, driven by a generated member, with Maya Khoury's completed booking, demo script §8.1 (4)), 1 `lapsed`, 1 `cancelled` |

*(As built, Thu 24 Dec 2026, B104: the one-off trips are 35: 8 more upcoming trips leave CSM, CSH, CFDSS, CIS, CLN, CLS, CZB and CZB-TAA (with CST's, every campus has a driver both ways even on a holiday, when the weekly series make none), and 5 more completed commutes with one completed seat each reach back to 13 days, so past trips are 15. None is a trip a demo scene reads, and none of the new upcoming trips goes to a campus.)*

- **Matching:** 12 pending requests (RQ1 and Léa Azar's, both on T1, whose promise holds with their stops, and no other on Karim's trips; demo script §8.1 (2), §8.2 (9)), 4 pending invites (IV1), 8 pins (6 `open`, 1 `matched`, 1 `expired`; at least 3 campuses among them), 3 standing weekly bookings. *(As built, Wed 23 Dec 2026: IV1 is not seeded, since it would change two demo scenes; the 4 invites are between generated members. The weekly bookings are not seeded yet.)*
- **Bookings (27):** 18 upcoming `confirmed` (4 from weekly renewals), 6 `completed` (among them Léa Azar's and Tarek Daher's on T0 and Maya Khoury's B3 on T3), 2 `no_show` (one with an open driver-side dispute; Léa Azar's B4 on T4, its mark confirmed), 1 `cancelled_by_passenger` late (U-CXL pattern). *(Identity rules, Fri 2 Oct 2026: 26 → 27 with B4, so the demo shows a lost mark.)* *(S0-38, same day: B4 now shows instead that a confirmed no-show leaves Léa Azar's mark in place.)*
- **Chats:** 10 conversations with 3–8 English template messages and quick replies each (« I'm at the Kaslik exit », « Running 5 min late, sorry! »); in Maya Khoury's chat about her past ride with a generated driver, the driver asks for cash on top of the share (demo script §8.1 (4)).
- **Safety:** reports: « asked me for cash » (`open`, PLAN S10), a harassment report (`in_review`, evidence snapshot), one `dismissed`; blocks: Karim → Ziad, Elie → Omar; actions: 1 warn, 1 suspension (Tarek), 1 ban (Omar, with its `banned_subjects` row). The warn targets a generated member, never Karim or Maya (identity rules, 2 Oct 2026); since S0-38 no warn, suspension or ban removes a Verified mark anyway.
- **Marks (Core):** 1 confirmed driver late cancellation, 1 pending passenger no-show (disputed), 1 confirmed passenger no-show (RE1, Léa Azar on T4; identity rules), 1 pending late arrival (Core since S0-58). None of them removes a Verified mark, pending or confirmed (S0-38, §5.5).
- **Trip day (Core since S0-58):** T0 has its `driver_started_at`, one ended live session (`campus_reached`) and the trip-level geofence arrival (moved from the X2 seed).
- **Ratings (X4):** 8 on completed trips, 6 revealed, 2 one-sided and hidden; Karim has ≥ 3 revealed, so his average shows. *(As built, Sat 26 Dec 2026, B76: `supabase/seed/demo-ratings.json`; Karim's three are from Maya, Léa and Tarek. `features.ratings` stays as the reference seed leaves it, off.)*
- **Wallet (X6):** « Test credit: US$20.00 (fictitious) » per member as balanced top-up journals; Maya at US$0.
- **Notifications:** one inbox row per seeded event, a few unread. *(As built, Wed 23 Dec 2026: the part 2 rows cover the seeded seats and invites; other seeded events have only the rows their own layer or RPC writes.)*

### 14.5 What each extra adds to the seed
X1 the cars and photos (initials only) · X2 nothing (since S0-58 the core seed has the ended live session and the geofence arrival on T0) · X3 the price reference rows and `impact_records` for the completed bookings · X4 the ratings · X6 the wallet journals. Each extra extends the seed in its own PR.

### 14.6 Production guard (config test in CI and in `preflight.sh`)
Production must contain **no** `profiles.is_demo = true`, no identity whose e-mail domain is or ends with `demo.usj.test`, no demo tenant id, no Keycloak identity, no `wallet_provider = 'mock'` account unless `WALLET_ALLOW_MOCK=true`, and `app.env = 'production'` with `profile <> 'demo'`.

As built (B23): `private.production_guard(p_settings)` returns one row per broken rule (`app_env`, `timing_profile`, `demo_profile`, `demo_domain`, `demo_tenant`, `keycloak_identity`) and no row when the database passes. `preflight.sh` passes false, which leaves out the two settings `deploy.sh` writes after it, and checks the environment file for them. The mock wallet rule comes with X6.

---

## 15. Name reconciliation with the other sections
The final names are the ones in §2–§6. Where another section used a different name, it should switch to the final one. **Integration pass (27 Sep 2026):** every row below has been applied in the other sections; the further cross-section decisions (RPC names, Edge Functions, settings keys, screens, traffic provider) are in `00-DESIGN-INDEX.md` §6, and its §11 is the full old → new list.

| Section | Proposed | Final | Why |
|---|---|---|---|
| 03 | `trip_series.origin_point`, `origin_label` | `home_pin`, `home_label` | the driver's pin is the origin *or* the destination depending on direction |
| 03 | `profiles.deletion_state`, `banned_at`, `rating_avg`, `rating_count` | `profile_private.account_status` (`deleting`, `banned`), `banned_subjects.banned_at`, `profile_private.rating_avg/rating_count` | card fields only in `profiles` |
| 03 | `trips.driver_pseudonym`, `bookings.passenger_pseudonym` | not added | pseudonymisation = the id set null; aggregates are per trip and per booking (`impact_records`) |
| 03 | attestation kinds `adult_18`, `licence_insurance`; consents `kind`, `version`, `granted`, `at` | `age_18_plus`, `driver_licence_insurance`; `purpose`, `text_version`, `action`, `created_at` | sections 05 and 08 already use these |
| 03 | reliability kinds `driver_late_cancel`, `passenger_no_show`, … | `kind` (`late_cancel`, `no_show`, `late_arrival`) + `role` | one enum, counts per role |
| 03 | `disputes.subject` text, `decision jsonb`, `reason` | `subject` enum (section 06's values + `interrupted_trip`), `decision` enum + `decision_detail jsonb`, `resolution_reason` | typed decisions |
| 03 | wallet tables without a schema; `wallet_holds.status` values | schema `wallet`; statuses kept (`held`, `scheduled`, `disputed`, `release_blocked`, `settled`) + `outcome`, `rule`, `tier` | research 10, PLAN PAY-2, section 08 AZ-1 |
| 03 / 04 | Edge Function `trip-quote` (03) vs `route-compute` (01) | `trip-quote` (03 and 04 agree; 01's `route-compute` and `eta-compute` retired) | integration pass |
| 04 | `trip_status` `published`; `stop_kind` `driver_home`, `passenger`, `campus`; `calendar_exceptions` | `scheduled` (+ `lapsed`); `origin`, `pickup`, `dropoff`, `destination`; `holidays` | section 03's state machines and stop model |
| 04 | `pricing_settings.full_cost_source` etc., `traffic_api_usage`, `impact_records`, `route_status`, `peak_applied`, `campuses.geofence`, `electricity_tier`, `commute_counterfactual` | adopted as proposed | pricing and impact owner |
| 05 | `booking_series`, `contests`, `faculties.id` + `profiles.faculty_id` | `series_bookings`, `disputes`, `faculties.code` + `profiles.faculty_code` | two other sections already agreed |
| 05 | `trip_stops.kind` `driver_start`, `pickup`, `dropoff`, `campus`; `ride_requests.status` `withdrawn_auto`; `badge_source` `idp`, `domain`, `self`; `trips.version` | `origin`, `pickup`, `dropoff`, `destination`; `withdrawn` + `closed_reason`; `idp_role`, `email_domain`, `self_declared`; `edit_seq` | one stop model; system withdrawals keep one status |
| 05 | `legal_documents.doc`, `body`; `wallet_topups.amount_cents` | `kind`, `body_md`; `amount_minor` | money suffix `_minor` everywhere |
| 06 | `holidays.date`, `to_be_confirmed` | `local_date`, `confirmed` (= not to be confirmed) | section 03 |
| 06 | `app_settings.group` | `setting_group` | `group` is a reserved word |
| 06 | `moderation_actions.lifted_at/lifted_by/lift_reason`, `idp_subject_hash` | a `lift` row (`lifts_action_id`); `banned_subjects.subject_hash` | the table is append-only, and a lifted ban's hash must be deletable |
| 06 | `electricity_prices.month`, `tariff_label`, `entered_by`; `pricing_settings.min_seat_share_minor`, `consumption_factors`, fx columns | `period_month`, `tier`, `decided_by`; `min_seat_minor`, `rw_factor_*`, the `fx_rates` table | section 04 owns pricing names |
| 06 | GUC `app.environment` | `app.env` | section 01 |
| 08 | `report_evidence` table | `reports.evidence` + `conversations.legal_hold` | sections 03 and 06 read `reports.evidence` |
| 08 | `wallet_provider_inbox` | `wallet.wallet_provider_events` | section 03 |
| 08 | `profiles.account_status` | `profile_private.account_status` | never part of a member card |
| 08 | `moderation_actions.subject_hash` | `banned_subjects.subject_hash` | as above |
| 08 | topic `conv:<id>` | `conversation:<id>` | section 05 |
| 08 | bucket `vehicle-photos` | none in v1 | section 01 §11 (no car photo in APP-CONCEPT extra 1) |
| 08 | `auth.allowed_tenants`, `auth.allowed_email_domains` settings; AZ-3 "anon has no function" | the GUCs `app.auth_allowed_tids`, `app.auth_allowed_email_domains`; one anon function, `get_public_config()` | section 01 AR-5 and §21 |
| 01 | `provider_usage`, `app_settings.is_public` | `private.traffic_api_usage` (section 04's per-call log), `app_settings.visibility` | one guard table; three visibility levels |

**Campus update (Fri 2 Oct 2026): name conflicts that touch this section.** The final names stay this section's; nothing here is renamed. The other sections switch to the Final column (06 and 05 had already done so for several rows by the end of 2 Oct 2026; the Proposed column records what each verifier found):

| Section | Proposed | Final | Why |
|---|---|---|---|
| 05 (M11, M16, M22, §7, New names) | `get_home().recent_campus_ids[]` | `get_my_recent_campuses()` (§7.1) | derived from the caller's own rows, no stored list; no `get_home` RPC is defined in 03 or here |
| 06 §9.7 | `campuses.code` check `^[A-Z0-9-]{2,10}$` | CHECK `code ~ '^[A-Z]{2,6}(-[A-Z]{2,4})?$'` (§6.2.1) | the database constraint wins; every seeded code fits it (`CZB-TAA` included); the console form should use the same pattern |
| 06 OQ-C8, §9.7, RQ-11(b); 04 N14; 05 Q8; 03 OQ-10 | `campuses.geofence` NOT NULL (a 300 m circle stored as a polygon) | `geofence` **nullable**; null = section 04's fallback circle of `arrival.campus_fallback_radius_m` (§6.2.1) | an unknown outline stays visibly unknown (DQ-9) instead of a made-up polygon; the console may still save a circle as a polygon when the admin chooses to |
| index New names ("research-file field only") | `aliases` not a column | `campuses.aliases` text[] (§6.2.1) | the "Where to?" search matches `CSS` for CFDSS (campuses.md Q10) |
| 06 §9.7, AC-19; 03 OQ-12; 09 and BUILD-STEPS B44 | closing a campus: "future trips only" (06 AC-19, 03 OQ-12) or "scheduled items run to their end" (old DQ-7) | refused with `campus_in_use` while a trip, series or open pin is scheduled; `last_active_campus`; a temporary stop is a `closure` row (DQ-7) | one rule, 06 §9.7's |
| 06 AC-20, §9.5 | member role shown per member on the console's member detail | `profiles.badge` granted to no one; read only as counts through `admin_stats()` (§6.1.1, DQ-6) | the S0-19 default "kept, console statistics only, never shown to members"; if the student wants it on the member detail, DQ-6 changes first |

---

## 16. Done-when checks for the data-model steps
- [ ] Every table of §2 exists in its schema with the columns, types, nulls, defaults and constraints of §6 (`supabase gen types` matches the committed types).
- [ ] RLS is enabled on every table of `public`, `private` and `wallet`; the §12.2 matrix passes in full for every persona; the writes, columns and structure families of §12.3 pass.
- [ ] `anon` can execute exactly `get_public_config()` and nothing else; `service_role` has no table privilege.
- [ ] `in_ride_context` returns exactly section 08 §6.4's truth table (pgTAP, both directions, with blocks, bans, the 24 h cancel window and purged conversations).
- [ ] A member can never page `trips`, `trip_stops`, `profiles` or `passenger_requests` beyond their links (T-EQ and the search cap of 20).
- [ ] The Verified mark (identity rules, Fri 2 Oct 2026; a milestone since S0-38): `profiles.verified_at` is set once by `private.mark_verified` inside section 03's BK-6, BK-14 and TR-8 and never cleared; `private.is_verified` gives the §12.3 results for every persona and section 03's T-VER tests pass; `verified_at` is granted to no API role and member responses carry only the `verified` boolean; `authenticated` cannot execute either helper.
- [ ] The evidence CHECK rejects the three smuggling payloads; T-GEO-1 passes.
- [ ] Append-only tables reject updates and deletes; ledger journals balance; the overdraft and concurrency tests pass (X6).
- [ ] The retention job's sub-steps pass their back-dated fixtures twice in a row with the same counts.
- [ ] `data-inventory.yaml` covers 100 % of columns; Splinter 0 ERROR; every WARN has a reason.
- [ ] The reference seed has the 9 campus rows of §14.1, all active, with a geofence for CST, CSM, CSH, CIS and CLS and null for the other four; a second, third … active campus is accepted (no one-campus limit); the campus tests of §12.3 pass.
- [ ] `demo:reset` builds the §14 dataset in under 30 s, deterministically; the production guard of §14.6 fails on a seeded database and passes on an empty one.
- [ ] The upgrade test passes from the previous release; the self-host parity job passes nightly.

---

## 17. Sources
- Supabase changelog, "Breaking change: tables not exposed to Data and GraphQL API automatically" (new projects from 30 May 2026, all projects from 30 Oct 2026; the recommended explicit `grant` pattern) [V, read 27 Sep 2026]: https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
- Supabase Postgres extension versions (PostGIS 3.3.7 on Postgres 17; pg_cron 1.6.4; pgTAP 1.3.3; no Postgres 18 build) [V, read 27 Sep 2026]: https://raw.githubusercontent.com/supabase/postgres/develop/nix/ext/versions.json
- Supabase database advisors (lints 0003, 0006, 0008, 0010, 0013, 0015, 0023, 0024, 0028, 0029 and their levels) [V, read 27 Sep 2026]: https://supabase.com/docs/guides/database/database-advisors
- Research files in `research/`: 03 §4–§5 (identity keys, `custom_claims`, data-model sketch), 04 §3–§6 (detour, CO₂, chat, push), 05 §4 and §6 (inventory, retention, RBAC, policy sketches, fake data), 07 B.2 (stack), 08 §5 (money tables), 09 §3 (live sessions, Realtime policies), 10 §1 and §4 (limits, ledger, holds), 11 §1–§3 (fuel pipeline, vehicle data, formula), 12 §4–§5 (evidence whitelist, timeline, pgTAP), each with its own verified URLs.
- Parallel design sections read on 27 Sep 2026: `01-architecture.md`, `03-domain-logic.md`, `04-matching-maps-pricing.md`, `05-mobile-app.md`, `06-admin-console.md`, `08-security-privacy.md`; the integration pass (`00-DESIGN-INDEX.md`) read all nine.

---

## Open questions
Only items this design cannot settle itself (each answered by USJ, STI or USJ legal). Each has a default that applies until someone answers.

| # | Question | Who | Recommended default |
|---|---|---|---|
| DQ-1 | **Legal-ceiling coefficient.** Is the French tax barème (section 04 D4-13: US$0.4616 per km) an acceptable "published per-km cost table" for the cost-sharing cap, or does USJ legal prefer another source? | USJ legal | Seed 0.4616 with its source text; admin-editable with a reason; a new version never touches locked prices |
| DQ-2 | **Declared retention periods** (Law 81 Art. 90 and the Art. 95–96 declaration): chat, pins and trip events 30 days after the trip; trips and bookings pseudonymised at 12 months; reports 12 months after closure; audit log 12 months | USJ (data-protection contact) | §10.1 as written |
| DQ-3 | **Retention of the wallet mirror in production** (the partner keeps its own records ≥ 5 years) | USJ legal and finance, at go-live | Never purge `wallet.*` automatically; pseudonymise at account deletion; decide before the first real money moves |
| DQ-4 | **Affiliation source.** Will STI emit app roles or groups for student / teacher / PSG, or only the e-mail domain? (Only matters for console statistics now, S0-19) | STI | IdP role when emitted (`idp_role`); else `@net.usj.edu.lb` → student (`email_domain`); else null, **never asked of the member** (campus update, 2 Oct 2026: the old "member picks teacher or PSG at onboarding, `self_declared`" default is dropped); an admin can correct it (`admin`) |
| DQ-5 | **Faculty list.** The official codes, and whether a teacher attached to several faculties shows one or several | USJ | Seed the public faculty list from usj.edu.lb plus PSG services; faculty is optional and member-entered (S0-20); at most one "main" faculty per member |
| DQ-6 | **Is the member role stored at all?** S0-19 shows no role to members; the role may still come from the USJ sign-in | the student, then USJ (data-protection contact) | **Kept, console statistics only, never shown to members:** `profiles.badge` and `profile_private.badge_source` stay, are not granted to `authenticated`, and appear only as counts in `admin_stats()`. If the answer is "not stored", both columns and the `member_badge` and `badge_source` enums are dropped before the first migration. **Settled Fri 2 Oct 2026 (S0-37):** stored, for console totals only (Stats aggregates through `admin_stats()`), never per member and never to members; the columns, enums and grants stay as described in §4 and §6.1.1, and nothing is dropped |
| DQ-7 | **A campus that closes** (`active` set to false) while trips, series or pins to it are scheduled | the student, then USJ | **Closing is refused while anything is still scheduled to or from it** (section 06 §9.7): `admin_upsert_campus` returns `campus_in_use` (with `detail.count`) while the campus has a trip that has not departed (`status = 'scheduled'`), a series that can still materialise dates (`status in ('active','paused')`) or an `open` pin; closing the last active campus returns `last_active_campus`. Drivers and passengers cancel or end those first under the normal rules. For a day or a few days, the admin adds a `closure` row of `holidays` with that `campus_id` instead (§6.2.3, section 06 §9.8, section 03 §3.2). Once closed, new trips, series and pins to it are refused, it leaves `search_trips` and the "Where to?" list, and its row and history stay. *(Fri 2 Oct 2026, verifier fix: the earlier default, "trips already materialised and open pins run to their end; a series stops materialising new dates", is withdrawn because it contradicted 06 §9.7; 09 B44 and BUILD-STEPS B44 should test the refusal. 06 AC-19 (aligned the same day) and 03 OQ-12 already treat series and open pins like future trips.)* |
| DQ-8 | **Rush hour outside Greater Beirut.** `pricing_settings.peak_windows` and `peak_factor` were set for Beirut, Metn and Kesrouan; trips now reach Tripoli, Saida and Zahlé (S0-30) | section 04 owner, then the student | Answered by section 04 (§7.1, OQ4-8): rush hour counts only when the home-side pin is inside `peak_region`, Greater Beirut, seeded in version 1 (B69 part 2, Thu 24 Dec 2026); OQ4-8 stays with the student and USJ |
| DQ-9 | **Campus points and outlines** (campuses.md Q1, Q4, Q5, Q7, Q8, Q9, Q10): the drop-off gates, the Taanaïl point, Rue de Damas as one or three destinations, the Zahlé and CLN points, outlines for CFDSS, CLN, CZB and CZB-TAA, the CFDSS code | STI, campus administrators | The §14.1 seed as written: ref points in `location`, no `campus_gate` rows, null geofences (300 m circle) where OSM has no outline, three Rue de Damas rows, `CFDSS` with alias `CSS`. Each answer is a data change through `admin_upsert_campus` or `admin_upsert_place`, not a migration |
| DQ-10 | **Console staff personas on mock-ups** (campus update, verifier fix, 2 Oct 2026). S0-18 says mock-ups and personas show students only, but the seeded admin (Joseph Chahine, PSG) and moderator (Lina Fares, teacher) are not students | answered Wed 21 Oct 2026 (Step 0 log; demo script OQ-DS-8): the default below, which also covers a console screen inside a demo scene | App mock-ups, screenshots, accessibility examples and demo scenes use only the student personas of §14.3. Console mock-ups show the staff personas by name only, with no affiliation (no screen shows a badge, S0-19); the seed keeps their affiliations for the mix. If the answer is "students only there too", two generated students take the moderator and admin roles in the demo seed |

## New names proposed
**Campus update (Fri 2 Oct 2026):** column `campuses.aliases` (text[]); RPC `get_my_recent_campuses()` (§7.1, the "Where to?" card); campus code `CZB-TAA` (a seed value, from campuses.md); the `places.district` values `Koura`, `Tripoli`, `Saida`, `Zahle`; pgTAP fixture trip `T2`; open questions DQ-6 to DQ-9. No new table, enum or index. Verifier fixes (same day): open question DQ-10 only; no new table, column, enum, RPC or error code (`campus_in_use` and `last_active_campus` are section 06's).

**Identity rules (Fri 2 Oct 2026, S0-34..S0-37):** internal functions `private.verified_state(uuid)` and `private.is_verified(uuid)` (§5.5); the read-model field `verified` (boolean, on every person object of the member reads, §7.1); pgTAP fixture trips `T3` and `T4`, bookings `B3` and `B4` and the reliability mark `RE1` (§12.1). No new table, column, enum, index, RPC or error code.

**Verified as a milestone (Fri 2 Oct 2026, S0-38):** column `profiles.verified_at` (timestamptz, null; not granted to members) and internal function `private.mark_verified(uuid, timestamptz)` (§5.5); `private.verified_state(uuid)` is retired before any code, and `private.is_verified(uuid)` stays as a one-line reader of the column. No new table, enum, index, RPC or error code (the paragraph above, "no new column", predates this one).

**Schemas:** `private` (server-only), `svc` (service RPCs, section 03), `wallet` (ledger, X6).

**Tables (not in the shared list):** `identity_links`, `session_sso` (section 08), `legal_documents`, `faculties`, `data_exports`, `banned_subjects` (section 03), `holidays` (sections 03, 06), `route_cache`, `trip_series_exceptions` (section 03), `trip_changes` (section 05), `route_quotes`, `series_bookings`, `disputes`, `impact_records` (section 04), `fx_rates`, `wallet_journals` (section 03), `wallet_topups`, `wallet_provider_events`, `wallet_adjustments` (section 08), `wallet_recon_exceptions` (section 03), `idempotency_keys`, `rate_limit_counters` (section 08), `traffic_api_usage` (section 04), `job_runs` (section 03); private view `impact_totals` (section 04). Reserved for X7: `saved_searches`, `notification_preferences`, `conversation_members`.

**Enums:** `member_badge`, `badge_source`, `account_status`, `staff_role`, `attestation_kind`, `consent_purpose`, `consent_action`, `legal_document_kind`, `faculty_kind`, `export_status`, `setting_visibility`, `place_kind`, `holiday_kind`, `trip_direction`, `series_status`, `series_exception_kind`, `trip_status`, `late_status`, `route_status`, `stop_kind`, `stop_status`, `passenger_request_status`, `time_kind`, `ride_request_kind`, `request_scope`, `ride_request_status`, `series_booking_status`, `booking_status`, `cancel_reason`, `actor_kind`, `message_kind`, `outbox_status`, `push_provider`, `device_platform`, `report_category`, `report_source`, `report_status`, `moderation_action_kind`, `trip_role`, `reliability_kind`, `reliability_status`, `dispute_subject`, `dispute_opener`, `dispute_status`, `dispute_decision`, `rating_tag`, `live_end_reason`, `arrival_source`, `arrival_flag`, `commute_counterfactual`, `vehicle_powertrain`, `vehicle_category`, `consumption_source`, `vehicle_review_status`, `fuel_grade`, `price_status`, `price_source`, `price_mode`, `electricity_tier`, `traffic_purpose`, `payment_mode`, `wallet_account_kind`, `wallet_journal_kind`, `hold_status`, `hold_outcome`, `hold_rule`, `wallet_provider`, `topup_channel`, `topup_status`, `withdrawal_method`, `withdrawal_status`.

**Notable columns:** `profiles.is_demo`, `verified_at` (S0-38); `profile_private.account_status`, `suspended_until`, `onboarded_at`, `accept_invites`, `commute_counterfactual`, `rating_avg`, `rating_count`; `trips.occurrence_date`, `detached`, `window_end_at`, `seats_booked`, `is_full`, `route_version`, `route_status`, `osrm_dataset_version`, `edit_seq`, `driver_started_at` (S0-58), `late_status`, `late_by_s`, `final_paid_seats`, `peak_applied`, `cap_total_minor`; `trip_stops.owner_id`, `promised_at`, `status`; `bookings.status_before_dispute`, `pickup_stop_id`, `edit_seq_seen`, `free_cancel_until`, `at_pickup_at`, `rules_snapshot`, `price_locked_minor`, `price_final_minor`; `ride_requests.scope`, `closed_reason`, `price_seen_minor`; `conversations.read_only_at`, `purge_after`, `legal_hold`; `moderation_actions.lifts_action_id`, `user_message`; `arrival_events.effective_ts`, `late_by_s`; `app_settings.value_schema`, `visibility`, `editable`, `setting_group`, `phase`, `description_key`; `wallet_ledger.prev_hash`, `row_hash`; `audit_log.prev_hash`, `row_hash`.

**Functions:** RLS helpers `private.rls_active_member`, `rls_block_set`, `rls_trip_driver`, `rls_trip_passenger`, `rls_trip_participant`, `rls_trip_requester`, `rls_trip_linked`, `rls_series_member`, `rls_in_ride_context`, `rls_conversation_member`, `rls_can_watch_live`, `rls_can_read_live`, `rls_can_send_live`; internal `private.is_active_member`, `can_drive`, `block_set`, `booking_is_live`, `in_ride_context` (section 08's name), `is_verified`, `mark_verified` (identity rules, §5.5; `verified_state` retired by S0-38), `topic_uuid`, `try_uuid`, `plate_hint`, `search_key`, `is_clean_text`, `weekdays_ok`, `params_ok`, `arrival_evidence_ok`, `touch_updated_at`, `forbid_update_delete`, `check_transition`, `bootstrap_admin`; `wallet.apply_ledger_leg`, `wallet.check_journal_balanced`; the retention sub-steps `private.job_retention_exports`, `private.job_retention_reference` (the others are section 08's); `get_public_config()` (section 01).

**Settings, GUCs, files:** GUCs `cousj.ledger_apply`, `cousj.retention_job`, `cousj.allow_demo_reset` (transaction-local guards); files `docs/data-inventory.yaml`, `seed/personas.json`, `scripts/seed/seed.ts`, `supabase/seed.sql`, `supabase/seed/*.csv`, `packages/api-client/src/database.types.ts`; test families T-GRANT-*, T-FN-*, T-GEO-1, T-APPEND-1, T-LEDGER-*, T-TRANS-*, T-EVID-1, T-EQ-*, T-STAFF-1; spike S-SEED-1; personas `U-NEW`, `U-BAN`.
