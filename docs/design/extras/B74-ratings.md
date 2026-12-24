# X4 · Ratings and reliability counts: design pass (B74)

Written Thu 24 Dec 2026, after most of B75 and part of B76 were built on branches that are not on `main`:
`step/b75-ratings-db`, `step/b75-ratings-app` (M48), `step/b76-rating-summary`, `step/b76-ratings-screen` (M49) and
`step/b76-console-ratings-page`. The F2 boards for M48 and M49 are in `docs/design/screens/`. This page records where
the build differs from the design and lists only what is missing. 03 §3.13 and §3.14, 05 M35, M48 and M49, and 06
CON-X4 stay the design; where this page and they disagree, the higher document wins until the difference is accepted.
Status: **not signed** (see "For the student").

## What the branches build

- Ratings table, `submit_rating`, `list_pending_ratings`, double-blind reveal within 7 days, average from 3, job
  `ratings-prompt` (sends `rating.requested`), export and 12-month unlinking; all off behind `features.ratings`.
- M48 from the arrival sheet's "Rate {name}", with a private report offered at 1 or 2 stars (M62, source `rating`).
- `get_my_rating_summary` with a private `private.reliability_counts`, M49 and its Profile row.
- The console's ratings block on the user page: screen built; its database part is saved as a patch, not pushed
  (`lanes/X4-ratings/patches/` in project files).

## Where the build differs from the design

| Design                                | Built                                                    | Verdict                                                      |
| ------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| Job `ratings-close` (03 §6)           | Not built; `ratings-prompt` only                         | Right: nothing changes when a window ends                    |
| Rating across a block                 | Cannot be rated and is not listed                        | Right: other reads of the ride hide it too                   |
| Board M48: 96 dp photo                | 64 dp initials avatar                                    | Right until X1 brings photos                                 |
| 05 M49 shows pending ratings to give  | M49 lists none; the arrival sheet and the push offer them | Accept (S0-131's layout)                                     |
| 05 M49 "Counts only" line on screen   | Moved to Help (S0-131), not written yet                  | Missing: build part 6                                        |
| 03 §1.6 counts by `user_id`           | Private helper only; no member can ask another's counts  | Right                                                        |

## What is missing

1. **Counts and average shown to others** (P1 ride contexts only, 05 §4.3): the person card (M35), search result
   rows, the trip page (M26, `driver_rating`, `driver_reliability`), request and invite rows. Nothing shows them yet.
2. **Home's line "Rate your trip with …"** (05 M11 attention list, `ratings_to_give`): not built.
3. **Demo data:** no seed makes ratings (02 §14.4: 8, 6 revealed, Karim at least 3), so DS-X4-1 cannot run.
4. **The verified-mark test** that B75's done-when names (a 1-star rating leaves `profiles.verified_at` unchanged,
   03 T-VER-6) is not in the ratings tests.
5. `features.ratings` cannot be turned on: its registry row is `editable = false`.
6. The Help line, `e4-01`, a device run, docs, clip and the gate (B77).

Already there, nothing to build: the push text and the notification routes for `rating.requested` and
`rating.revealed`, and the console's "rating" report source.

## Build parts, in order

Each database part is critical. Migration versions are drafts until landing. The branches are stacked, so land them
bottom up and merge `main` into each; all conflict with `main` today (generated files, `security/splinter-allow.yaml`,
shared tests and fixtures, and for the app branches `WrapUpHost.tsx`, `en.json`).

1. **Database** (`step/b75-ratings-db`, about 1,500 lines, built). Add the verified-mark test (item 4). Its migrations
   replace `private.export_data` and `private.job_pseudonymise_history`: compare both with `main` before landing.
   Waits for: the stale-copy check on the landing list.
2. **M48** (`step/b75-ratings-app`, about 900 lines after part 1, built). Its copy of the database migrations is older:
   keep the landed ones. Waits for: part 1; a fresh critique.
3. **Summary and M49** (`step/b76-rating-summary`, about 200, then `step/b76-ratings-screen`, about 750; built). Waits
   for: parts 1 and 2.
4. **Person card counts** (about 250 lines): a private helper `private.member_reputation(p_user_id, p_now)` giving
   the average (null under 3), the count and the three reliability counts, null while the flag is off;
   `get_person_card` adds it; schema, api-client, M35 and tests. Matrix rows for the new cells. Waits for: part 3.
5. **Search rows, trip page, requests** (three pull requests of about 300 to 500 lines, one per read:
   `search_trips` with the `search-trips` function and `TripCard`; `get_trip` with M26; `list_ride_requests`,
   `search_passenger_requests` and `list_my_passenger_requests` with their rows). Each restates a whole function, so
   only one is open at a time with other work on the same function. Waits for: part 4.
6. **Home line, Help line** (about 150 lines): `AttentionLine.tsx` reads `list_pending_ratings` while the flag is on
   (no `get_home` change), one row per pending ride, deep link to M48; the Help FAQ sentence. Waits for: part 3.
7. **Console ratings** (about 300 lines): apply the saved patch, rebuild `admin_get_user` from `main`'s newest text
   and land `step/b76-console-ratings-page`. Waits for: part 1 and the console branches it is stacked on.
8. **Demo data** (about 120 lines): `tools/seed/seed-ratings.ts` with the ratings of 02 §14.4, and confirm Léa
   Azar's confirmed no-show is seeded. Waits for: part 1 and the demo-seed owner.
9. **Turn-on switch** (about 60 lines): a migration setting `features.ratings` editable, value still `false`, with
   the two registry tests (`10-private-helpers`, `74-live-switch-on`) naming exactly the editable flags. Waits for:
   parts 2 to 7.
10. **`e4-01`** (about 120 lines): `e2e/maestro/ratings/e4-01.yaml`, added to `config.yaml`, with a setup step that
    rates as the other side (05 §19.2 names `e4/double-blind.yaml`; correct that row). Waits for: parts 2, 8 and 9
    and an emulator session.
11. **Mini-gate G-X4 (B77):** core suite green, `deps/g-x4`, double-blind shown, docs, clip, remaining-work note.
    Waits for: part 10 and the student's yes to turn the flag on in staging; the `v0.7.0` tag is the student's.

Demo-first order, if time is short: 1, 2, 3, 4, 8, 9, then 10 (DS-X4-1 needs M48, M49 and the person card).

## For the student (one batch with the other board checks)

- X4-a: M48 uses a smaller initials avatar until X1 brings photos, and M49 lists no pending ratings. Recommended:
  accept both.
