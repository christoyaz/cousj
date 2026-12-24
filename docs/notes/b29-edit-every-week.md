# b29-edit-every-week

"Only Mon / Every Monday" on a repeating trip's Edit page (B29, S0-111, DS-06).

## CHANGELOG

### Added

- B29: Edit trip on a repeating trip asks whether to change this day or every week.

## AI-USAGE

| Date            | Step | What was done                                                |
| --------------- | ---- | ------------------------------------------------------------ |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the scope choice on Edit trip. |

## decisions-log

| Date            | Id             | Decision                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B29-EDIT-EVERY | "Every Monday" saves the series' times, seats and note, then this day with update_trip. Other days already made keep theirs, and the page says so. The series goes first: refused, nothing changes; if this day is then refused, the page says the weeks are kept. | design 05 M30    |
