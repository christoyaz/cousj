# b37-retention

B37 part 3c of 5 (the passenger's weekly seat): retention, pseudonymising and export of the standing seats.

## CHANGELOG

### Added

- B37: a standing weekly seat's pickup point is removed 30 days after the seat ends and the seat is deleted 12 months after; a member's data export lists their standing weekly seats.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): part 3c, test first (red: the step missing, the export key missing). `job_retention_standing_seats`, the booking link taken off by the history job, `standing_seats` in the export, PT-PRIV-01's owed line removed. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full                                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude (coordinator's go, 24 Dec): the standing seat's retention is its own sub-step of the nightly job, not part of the history job: a seat is deleted 12 months after it ended (the design's "set the ids null at 12 months" has nothing left to keep once the row is gone), and the one link that outlives it, `bookings.series_booking_id`, is taken off by the history job together with the member ids. The export lists the member's own seats; the driver's side shows no passenger and no pickup and leaves out a seat a block hides from them. | `docs/design/03-domain-logic.md` §3.6 (as built, part 3c) |
