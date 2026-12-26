# b75-home-rate

Home's "needs your attention" line also names the rides still to rate (B75, X4).

## CHANGELOG

### Added

- B75: Home says when a ride waits to be rated and opens its rating; only while ratings are switched on.

## AI-USAGE

| Date            | Step | What was done                                        |
| --------------- | ---- | ---------------------------------------------------- |
| Fri 25 Dec 2026 | B75  | Claude Sonnet: the rating line on Home, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B75 | Decided by Claude: Home counts rides to rate from list_pending_ratings, not a new get_home count, so no migration; the line opens the first ride's M48. | 05 M11           |
