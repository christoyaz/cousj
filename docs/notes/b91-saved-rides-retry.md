# b91-saved-rides-retry

B91: a saved ride's alert whose reads do not get through offers Try again instead of going to "Where to?",
and the matching job makes at most 1000 searches a run, in a new order each run.

Measured on the local stack (27 Dec, throwaway script, rolled back): about 17 ms per `search_trips` call with 100
trips a day near the pin and a full page of results, so the searches of a full run take some 17 s of the 5
minute interval; picking the candidate trips adds about 0.5 ms per saved ride. A ride
left out is reached by a later run; with more rides than one budget covers, an alert can come later than 5 minutes.

## CHANGELOG

### Fixed

- B91: opening a saved ride's alert without a connection offers Try again (behind a flag, off).
- B91: one run of the saved rides job makes a bounded number of searches.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B91  | Cloud thread (Claude Sonnet): the alert's try-again state, the job's search budget and tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                            | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B91 | Decided by Claude: the matching job's cost, owed since 24 Dec, is capped at 1000 searches a run; rides are taken in an order that changes each run. |                  |
