# b70-seat-lock

B70 part 2b, second piece (extra X3): a seat is priced from the rows its booking names, and an edit that changes a
price input lowers each live seat's lock. `features.pricing` stays off.

## CHANGELOG

### Added

- A kept seat price follows the driver's own changes downwards, never upwards (switched off).

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): pricing from a booking's rows and the edit lock, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                     | Recorded in full       |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sat 26 Dec 2026 | B70 | Decided by Claude (technical): the edit lock is a trigger on `trips`, so `update_trip` is not re-created for it. It runs while the trip is scheduled, boarding or under way. | x3-pricing-impact §3.3 |
| Sat 26 Dec 2026 | B70 | Accepted: with `features.pricing` off, an edit of a price input (a clock change included) sets the live locks to 0, as every figure is 0 while it is off.                    | b70 review             |
