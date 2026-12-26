# b29-series-date

A weekly trip's single date can no longer be moved to another day, which made a second trip on the old day (B29).

## CHANGELOG

### Fixed

- B29: a driver can change the time of one day of a weekly trip, but no longer move it to another day.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B29  | Cloud thread (Claude Sonnet): review of offering, repeating and editing trips; this fix. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                               | Status           |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B29  | Decided by Claude (product): an occurrence of a weekly series keeps its date; the driver changes its time, or cancels that day and publishes a one-off trip. A trigger on `trips` holds it for every call that writes. | Recorded in full |
