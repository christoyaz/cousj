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
| 02 §6.8.1 counts and rating by `user_id` (08 names them too) | Private helper only; no member can ask another's | Right |
| 05 M35 shows top tags                 | 02 §7.1's card has none                                  | 02 wins (M35's own as-built note): no tags                   |

## What is missing

1. **Counts and average shown to others** (P1 ride contexts only): the person card (M35), search result rows and a
   prospect's card built from them, the trip page (M26), and the request a driver answers (M29,
   `get_ride_request`). Not request pins: 02 §7.1 allows only name and the check there.
2. **Entries to rate**: Home's line "Rate your trip with …" (05 M11) and "Rate" on past trips (05 M12). Neither is
   built.
3. **Demo data:** no seed makes ratings (02 §14.4: 8, 6 revealed, Karim at least 3), so DS-X4-1 cannot run.
4. **The verified-mark test** that B75's done-when names (a 1-star rating leaves `profiles.verified_at` unchanged,
   03 T-VER-6) is not in the ratings tests.
5. `features.ratings` cannot be turned on: its registry row is `editable = false`.
6. The Help line, `e4-01`, a device run, docs, clip and the gate (B77).

Already there, nothing to build: the push text and the notification routes for `rating.requested` and
`rating.revealed`, and the console's "rating" report source.

## Build parts, in order

Each database part is critical. Migration versions are drafts until landing, and a migration that re-creates a
function needs its `-- replaces:` line (`supabase/migrations/README.md`). The branches are stacked: land them bottom
up, merging `main` into each and resolving conflicts (generated files, `security/splinter-allow.yaml`, shared tests;
`WrapUpHost.tsx`, `en.json` and 05 for the app branches; console sources for the console branch). The app, summary
and screen branches still carry the old copies of the two database migrations (`20261224010000`, `20261224020000`):
delete them after merging the landed part 1. Before landing part 1, also read the lane README
(`lanes/X4-ratings/README.md` in project files) for owed items.

1. **Database** (`step/b75-ratings-db`, about 1,500 lines, built). Over the review size: split at its two
   migrations (ratings, then the prompt job), each with its tests. Add the verified-mark test (item 4). Its copy of
   `private.export_data` is older than `main`'s (it lacks `reason_code` in moderation actions): rebuild it from
   `main`'s newest text, and check `private.job_pseudonymise_history` the same way. Waits for: nothing.
2. **M48** (`step/b75-ratings-app`, about 900 lines after part 1, built; split screen and entry from the wrap-up if a
   seam holds). Waits for: part 1; a fresh critique.
3. **Summary and M49** (`step/b76-rating-summary`, about 200, then `step/b76-ratings-screen`, about 750; built). Waits
   for: parts 1 and 2.
4. **Person card** (about 250 lines): a private helper `private.member_reputation(p_user_id, p_now)` giving the
   average and the count (both null under 3, 02 §7.1) and the three reliability counts, all null while the flag is
   off; `get_person_card` adds it; schema, api-client, M35 and tests; matrix rows. Waits for: part 3.
5. **Other reads** (three pull requests of about 300 to 500 lines): `search_trips` with the `search-trips` function,
   `TripCard` and the prospect's card; `get_trip` with M26; `get_ride_request` with M29. Each restates a whole
   function, so only one is open at a time with other work on the same function. Waits for: part 4.
6. **Entries and Help** (about 200 lines): `home-queries.ts` and `HomeScreen.tsx` read `list_pending_ratings` while
   the flag is on and pass one "rating" row to `AttentionLine.tsx` (S0-87: one row per kind; with several pending
   ratings it opens the newest, and the next shows after it); no `get_home` change. "Rate" on Trips → Past rows.
   The Help FAQ sentence. Waits for: part 3.
7. **Console ratings** (about 300 lines): apply the saved patch, rebuild `admin_get_user` from `main`'s newest text
   and land `step/b76-console-ratings-page`. Waits for: part 1 and the console branches it is stacked on.
8. **Demo data** (about 120 lines): `tools/seed/seed-ratings.ts` with the ratings of 02 §14.4 (Karim has exactly
   three completed seats, so all three pairs must rate both ways for 6 revealed); Léa Azar's confirmed no-show is
   already seeded. Waits for: part 1 and the demo-seed owner.
9. **Turn-on switch** (about 60 lines): a migration setting `features.ratings` editable, value still `false`, with
   the two registry tests (`10-private-helpers`, `74-live-switch-on`) naming exactly the editable flags. Waits for:
   parts 2 to 8, so no flag can be turned on before its feature exists.
10. **`e4-01`** (about 120 lines): `e2e/maestro/ratings/e4-01.yaml`, added to `config.yaml`; its setup turns the
    flag on in the local stack and rates as the other side (05 §19.2 names `e4/double-blind.yaml`; correct that
    row). Waits for: part 9 and an emulator session.
11. **Mini-gate G-X4 (B77):** core suite green, `deps/g-x4`, double-blind shown, docs, clip, remaining-work note.
    Waits for: part 10 and the student's yes to turn the flag on in staging; the `v0.7.0` tag is the student's.

## For the student (one batch with the other board checks)

- X4-a: M48 uses a smaller initials avatar until X1 brings photos, and M49 lists no pending ratings. Recommended:
  accept both.
