# b43-retention-history

The nightly job takes member ids off trips 12 months after they ended (B43 part 7c).

## CHANGELOG

### Added

- B43: a trip with no driver can no longer be read on the trip-day summary by a member with no link to it.
- B43: 12 months after a trip ends, its driver, passengers and requesters are taken off it, and its stops and change
  history are deleted.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the 12-month pseudonymisation step of the job. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                              |     |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B43 | Decided by Claude: `job_pseudonymise_history` leaves a trip whole while it, a seat or a request on it is unfinished, or any report or contest row names it or a seat (staff party guards read the trip's ids), so such a trip waits for the moderation retention. It nulls `series_id` too. It takes the ids off the trip's ride requests with its bookings. Free text (request notes, cancellation reasons) is not touched: 02 §10.1 names ids only. |     |
