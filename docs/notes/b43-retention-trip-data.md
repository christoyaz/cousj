# b43-retention-trip-data

The nightly job deletes old places, requests and trip-day records (B43 part 7d).

## CHANGELOG

### Added

- B43: exact places are removed 30 days after a trip, saved route calculations after a day, ride requests that came
  to nothing and trip-day records after 30 days.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the location, request and trip-event steps of the job. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |     |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B43 | Decided by Claude: a ride request is dated from `decided_at`, else `expires_at`; trip events wait while a trip is boarding or in progress; a passenger request waits while a pending invite names it.                                                                                                                                                                                                                                                                                                                                                                                                |     |
| Wed 23 Dec 2026 | B43 | Owed low: `export_data` writes `[null, null]`, not `null`, for a removed start point (the fix copies the whole function, so it waits for its next change).                                                                                                                                                                                                                                                                                                                                                                                                                                           |     |
| Thu 24 Dec 2026 | B43 | Decided by Claude: a trip still `arrived` loses the driver's pin at 30 days too. Standing seats (`series_bookings`) have B37's `job_retention_standing_seats`, which this job runs; a series deleted 30 days after it ends takes its seats with it. An ended series loses its points at 30 days either way. A closed request waits while its trip is to come or running. A closed request, a seat and an ended series of a safety-cancelled trip wait until the 12-month job has taken the driver off the trip, so the audit list keeps hiding the cancel from an admin who was involved (06 §9.11). |     |
| Thu 24 Dec 2026 | B43 | Decided by Claude: `request.decline_cooldown_days` is at most 30, the time a declined request is kept, and `reliability.window` at most 12 months, the time a mark is kept.                                                                                                                                                                                                                                                                                                                                                                                                                          |     |
| Thu 24 Dec 2026 | B43 | Decided by Claude: deleting unsuccessful requests at 30 days ends the pair's right to report through that request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |     |
