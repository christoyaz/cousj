# b30-search-after-cancel

A cancelled, blocked or removed seat no longer takes the trip out of search (found by the weekly trip walk).

## CHANGELOG

### Fixed

- B30: a trip stays in search after a seat is cancelled or blocked, without showing the old route.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B30  | Cloud thread (Claude Sonnet, Opus review): a trip stays in search after a cancelled seat; tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B30 | Known limit, not met: with 2,000 trips in one search window a search takes about 660 ms (measured locally; target 300 ms; the previous function too). No work on it: a window that full is far beyond the competition's size.                                                                                                                                                                                                                                                                                                       | this note        |
| Thu 24 Dec 2026 | B30 | Decided by Claude (technical): while a trip's route is `stale`, search uses the straight line between its two ends (timed from its length, never past the promised arrival), until a new line is stored (the recompute of 04 §3.3.4 is not built). Three assertions on main that expected a removed stop to hide the trip (two in `21-search-trips`, one in `28-accept`) now expect it found, with a line away from that stop. The corridor is then judged on the straight line, so some pins near the old road no longer match it. | this note        |
