# b36-trip-change-calls

B36, part 1 of 2 of the passenger's change review (DS-09, M32): the calls as hooks, the rows, and the strip.

## CHANGELOG

### Added

- B36: the trip sheet can show the strip "Departure moved: 07:25 → 07:35" with Review for a passenger whose driver changed the trip, and the app has hooks that read the last change and send Keep my seat. The trip page and the M32 sheet that use them come in the next part.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the change strip on the trip sheet, the change hooks. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                      | Recorded in full                               |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Tue 22 Dec 2026 | B36 | Decided by Claude: M32 reads the change with its own call, `get_last_trip_change`, as built on the server (05 M32 says `get_trip(…).last_change`; get_trip carries only the `changed` flag), and only while that flag is true; the strip is an `info` StatusStrip with the `edit` icon (07 §5.9 S0-67) that takes the place of "You're booked"; the pickup line (next part) shows the new range alone because the server sends no old pickup. | apps/mobile/src/features/trip/useTripChange.ts |
