# X4 · Ratings and reliability counts: design pass (B74)

The opening below is the history of this pass; "Where it stands" says what is on `main` now.

Written Thu 24 Dec 2026, after most of B75 and part of B76 were built on branches that are not on `main`:
`step/b75-ratings-db`, `step/b75-ratings-app` (M48), `step/b76-rating-summary`, `step/b76-ratings-screen` (M49) and
`step/b76-console-ratings-page`. The F2 boards for M48 and M49 are in `docs/design/screens/`. This page records where
the build differs from the design and lists only what is missing. 03 §3.13 and §3.14, 05 M35, M48 and M49, and 06
CON-X4 stay the design; where this page and they disagree, the higher document wins until the difference is accepted.
Status: **accepted** Sat 26 Dec 2026 (see "Decided").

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
| 05 M49 "Counts only" line on screen   | Moved to Help (S0-131), not written yet                  | Built since (Help)                                           |
| 02 §6.8.1 counts and rating by `user_id` (08 names them too) | Private helper only; no member can ask another's | Right |
| 05 M35 shows top tags                 | 02 §7.1's card has none                                  | 02 wins (M35's own as-built note): no tags                   |

## Where it stands (Sat 26 Dec 2026)

The build parts this pass listed are on `main`: the database, M48, M49, the figures on the person card and searched rides, the counts on requests, the Home
line, Rate on past trips, the seeded ratings, the console block, the Help line, the switch an admin can turn (value
still off) and the Verified-mark test. `e4-01` passed on the Android emulator lane on Sat 26 Dec 2026. Left: the privacy notice, the device
run and the gate ([G-X4](../../gates/G-X4.md)).

## Decided (Sat 26 Dec 2026)

Decided by the PC manager under the student's delegation of 25 Dec (PR 1204), so the page is accepted.

- X4-a, yes: M48 uses the smaller initials avatar until X1 brings photos, and M49 lists no pending ratings.

Switching X4 on, the gate sign-off and tag, the next privacy notice and the phone session stay the student's.
