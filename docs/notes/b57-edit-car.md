# b57-edit-car

Extra X1 before its flag: the car of a published ride can be changed (database part).

## CHANGELOG

### Changed

- B57: `update_trip` and `update_trip_series` take the driver's own car (behind `features.vehicles`, off), and
  the change sheet says "The driver changed the car."

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): the car in the two edit functions, pgTAP first. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                        | Affects        |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Sat 26 Dec 2026 | B57-13 | A car change is an ordinary trip edit: riders are told and the old and new car ids are kept in the change (they can already read a driver's car by id, never its plate). Text that is no car id is `not_found`. | Design 03 §3.8 |
