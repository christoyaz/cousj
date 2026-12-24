# b91-saved-rides-entry

B91, app part 2 (X7): "Alert me about new matches" on the results, and the alert opening its search.

Known, low: if a second alert opens while the first is still loading and both searches return the same trip, the
first one's pickup point can win for that trip; the trip page shows the point before anything is sent.

## CHANGELOG

### Added

- B91: the search results offer "Alert me about new matches", and a saved ride's alert opens its search (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B91  | Cloud thread (Claude Sonnet): the M23 alert action and the saved ride's deep link, tested. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B91 | Decided by Claude: "Alert me" saves the searched weekday with the half hour up to the asked time (to a campus) or half an hour either side of it (from one). |                  |
