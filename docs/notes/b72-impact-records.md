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

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full               |
| --------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Thu 24 Dec 2026 | B72-1 | B72 is built before B69-B71. Until then `impact_records.money_saved_minor` is nullable and null (design 02 §6.11.7 has it not null: a zero would be false), the peak factor is 1.000 and every passenger takes the default 8.0 L/100 km. Records are frozen whether or not `features.pricing` is on; nothing shows them yet. A trip whose route is estimated gets no record (04 §3.7). A route left 'stale' by a released seat (the recompute is not built) is used as last planned, the released rider's leg and detour included, which understates the litres and CO2 saved and can overstate the km shared by that detour. A trigger drops the legs of removed stops when the route is next written, so they are not counted twice. | Design 02 §6.11.7, 04 §8.1     |
| Thu 24 Dec 2026 | B72-2 | The impact summary call: the member's own figures cover every semester; "all of USJ this semester" runs 1 September to 31 January, then 1 February to 31 August, and shows only once 5 different passengers are in it (02 §7.1). A figure with no record is null, never zero, so the app says "not available yet" (routing off records nothing). The member's own figures are those of the seats it rode (a driver's own drives are not counted). `set_commute_counterfactual` stores the answer of 04 §8.1; both calls are off with `features.pricing`. The faculty breakdown comes with the console block, and the demo seed still needs an X3 extension (direct distances) before the demo shows figures.                           | Design 02 §7.1, 04 §8, 05 M15b |
