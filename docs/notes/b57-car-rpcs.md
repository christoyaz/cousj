# b57-car-rpcs

Extra X1, part 2 of B57: the car RPCs (`features.vehicles` stays off).

## CHANGELOG

### Added

- B57: a member can search car models and add, edit, list and delete their cars, and a trip's car is read with the
  plate kept to the driver and confirmed passengers, all behind `features.vehicles` (off). No screen uses them yet.

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B57  | Cloud thread (Claude Sonnet): the five car RPCs, two error codes, their tests and the PT sweep. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full                                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Thu 24 Dec 2026 | B57 | Decided by Claude, where review-log X1-2 and X1-7 are silent: with the flag off each car RPC answers `invalid_input` (`vehicles`, `not_available`); 20 car saves a day (`limits.vehicle_saves_per_day`), so an add-and-delete loop cannot pile up archived plates; a paused series also holds its car; a deleted default passes to the oldest car left, and `p_is_default` false never unsets the default; a seat `completed` by the arrival keeps the plate for the hour after it (else X1-2's "trip's end + 1 h" would serve no passenger); a trip with no car answers null; the replay of `upsert_vehicle` stores the car's id only. Later part: `publish_trip` must take the caller's lock before it accepts a vehicle. Open before the flag goes on: `upsert_vehicle` lets a driver change the plate or model of a car a coming ride uses, and confirmed passengers then read the new values (X1-7 guards deletion only). | 03 §4 (Cars), 08 §14.2, `20261223600000_b57_car_rpcs.sql` |
