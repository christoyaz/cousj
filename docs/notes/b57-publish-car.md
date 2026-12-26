# b57-publish-car

Extra X1, piece 8 of B57: a published ride takes the driver's car (`features.vehicles` stays off).

## CHANGELOG

### Added

- B57: a published ride, and each trip of a weekly ride, can hold the driver's car.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): publish takes the car, client, pgTAP tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                           | Recorded in full                      |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Sat 26 Dec 2026 | B57 | Decided by Claude: a series' later trips get its car from a trigger, so the series job stays as it is; `update_trip` takes the car in a later part, before the extra is turned on. | `docs/design/03-domain-logic.md`, B57 |
