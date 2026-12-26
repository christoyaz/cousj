# b57-car-calls

Extra X1, piece 2 of B57: find, list, add and edit a car (database only; `features.vehicles` stays off).

## CHANGELOG

### Added

- B57: the server calls to search car models and to list, add and edit a member's cars (at most three), the eight
  "other car" categories, and a daily limit on car saves. No screen calls them yet.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B57  | Cloud thread (Claude Sonnet): the car calls, category rows, matrices, tests, sweep.    |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): main merged (now 348600, 348700); car calls join PT-INJ. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                      | Recorded in full                  |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Fri 25 Dec 2026 | B57 | Decided by Claude: a car in use keeps its model and plate (`vehicle_in_use`); a cap of three active cars answers `limit_reached`; `limits.vehicle_saves_per_day` is 20; the stored replay of a save holds the car's id only, never the plate. | `20261225348600_b57_car_rpcs.sql` |
