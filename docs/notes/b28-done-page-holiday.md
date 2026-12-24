# b28-done-page-holiday

The Published page names only a date that exists: the first one the server made, and none for a weekly publish with no trip yet (a holiday week).

## CHANGELOG

### Fixed

- B28: the "Your trip is published" page shows the first date really created for a weekly trip, or no date when there is none yet.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B28  | Cloud thread (Claude Sonnet): the demo walk found a date on a trip that did not exist. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B28 | Decided by Claude (design 05 M21 has no case for it): with no trip yet the line reads "Every Monday · To CST Mar Roukoz". A first date later than the chosen day is the one `publish_trip` returns. | this note        |
