# b36-trip-reason-grant

`trips.cancel_reason_code` leaves the member column grant (02 §6.3.3).

## CHANGELOG

### Changed

- A trip's cancel reason reaches members only through the app's own lists, not the trips table.

## AI-USAGE

| Date            | Step | What was done                                                      |
| --------------- | ---- | ------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): narrowed a column grant, with tests. |

## decisions-log

| Date            | Id        | Decision                                                                                            | Recorded in full |
| --------------- | --------- | --------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | b36-grant | Members no longer select `trips.cancel_reason_code`; the list RPCs word the reason for each reader. | 02 §6.3.3        |
