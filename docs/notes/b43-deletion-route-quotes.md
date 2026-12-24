# b43-deletion-route-quotes

A route quote made for a driver held a deleted passenger's exact points; a completed deletion now takes those quotes.

## CHANGELOG

### Fixed

- B43: deleting an account also deletes the drivers' route quotes that hold the member's pickup, pin or booked stop.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): failing probe, then the trigger that clears quotes at deletion. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                    | Recorded in full                                            |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Thu 24 Dec 2026 | B43 | Decided by Claude: a deletion deletes every quote of a trip the member had a seat on, by a trigger on profiles; `route_cache` stays (it never holds a member's pin). A quote lives 10 minutes, so a driver only asks again. | This note; 02 "Account deletion"; migration 20261225390000. |
