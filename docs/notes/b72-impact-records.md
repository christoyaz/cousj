# b72-impact-records

Impact USJ part 1: a frozen figure for each completed seat.

## CHANGELOG

### Added

- B72: Impact USJ figures are frozen when a trip completes (database only, not shown yet).

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B72  | Cloud thread (Claude Sonnet): impact records, their tests and export lines. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full           |
| --------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Thu 24 Dec 2026 | B72-1 | B72 is built before B69-B71. Until the prices are wired into bookings, `impact_records.money_saved_minor` is nullable and null (design 02 §6.11.7 has it not null: a zero would be false), the peak factor is 1.000 and every passenger takes the default 8.0 L/100 km: reading the member's own car (04 §8.1: an electric car claims no CO₂) is a condition for turning `features.vehicles` on, since a frozen figure is never rewritten. Records are frozen whether or not `features.pricing` is on; nothing shows them yet. A trip whose route is estimated gets no record (04 §3.7). A route left 'stale' by a removed stop (the recompute was refused or has not run) is used as last planned, the removed rider's leg and detour included, which understates the litres and CO2 saved and can overstate the km shared by that detour; one stale by an added stop (a weekly renewal) writes no record for the trip. A later date of a weekly seat takes the direct distance of the seat's first booking. A trigger drops the legs of removed stops when the route is next written, so they are not counted twice. | Design 02 §6.11.7, 04 §8.1 |
