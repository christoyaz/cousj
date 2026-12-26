# b57-car-delete

Extra X1, piece 3 of B57: delete a car and read a trip's car (database only; `features.vehicles` stays off).

## CHANGELOG

### Added

- B57: the server calls to remove a car (refused while a ride or weekly ride uses it) and to read the car of a trip,
  with the plate only for the driver and a confirmed passenger, until an hour after the ride. No screen calls them yet.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B57  | Cloud thread (Claude Sonnet): delete and trip-car calls, tests, sweep.  |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): main merged; the migration is now 349000. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                        | Recorded in full                                 |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Fri 25 Dec 2026 | B57 | Decided by Claude: removing a car archives it; a deleted default passes to the oldest car left; a deleted car is hidden from riders once its plate may no longer be read.       | `20261225349000_b57_car_delete_and_trip_car.sql` |
| Sat 26 Dec 2026 | B57 | Decided by Claude, widening review-log X1-2 and X1-7: a `completed` seat still reads the plate within the hour, and a paused weekly ride also keeps its car from being removed. | `docs/design/03-domain-logic.md`                 |
