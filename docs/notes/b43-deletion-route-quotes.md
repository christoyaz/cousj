# b43-deletion-route-quotes

A route quote held a deleted member's exact points (a passenger's pickup, a driver's origin); a completed deletion now takes
those quotes. Quotes that hold no point of a deleted member are not purged on this head: that arrives with the trip-data
retention job.

A quote that vanishes while a driver or an invited passenger accepts is refused as `invalid_input`, `quote_unknown`
(`private.apply_insertion_quote`): nothing is saved and no coordinate is in the error.

Owed: the finished trip's route line on another driver's trip, which passes through a deleted passenger's pickup, waits for
the trip-data retention.

## CHANGELOG

### Fixed

- B43: deleting an account also deletes the route quotes that hold the member's pickup, pin, booked stop or, for a driver, origin.
- B43: accepting a ride whose route quote has just been removed now answers that the quote is unknown, instead of a
  database error that carried the pickup point.

## AI-USAGE

| Date            | Step | What was done                                                                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): failing probe, then the trigger that clears quotes at deletion and the refusal for a vanished quote. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                              | Recorded in full                                            |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Thu 24 Dec 2026 | B43 | Decided by Claude: a deletion deletes every quote of a trip the member drove or had a seat on, by a trigger on profiles; `route_cache` stays (it never holds a member's pin). A quote lives 10 minutes, so its asker only asks again. | This note; 02 "Account deletion"; migration 20261225310000. |
