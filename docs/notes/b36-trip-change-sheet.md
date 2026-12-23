# b36-trip-change-sheet

B36, part 2 of 2 of the passenger's change review (DS-09, M32): the sheet and the wiring on the trip page.

## CHANGELOG

### Added

- B36: a passenger whose driver changed the trip taps Review on the strip and sees M32, "Karim Haddad changed Monday's trip": the departure and the arrival as the old time struck through then the new one, and the new pickup range. Keep my seat tells the driver's change was seen; Cancel for free opens the seat's cancel sheet.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the M32 sheet, wired on the passenger's trip page (M26). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full                                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Tue 22 Dec 2026 | B36 | Decided by Claude: "Cancel for free" closes M32 and opens M31 on the server's terms (05 M32 Writes) rather than cancelling at once; the pickup line shows the new range alone (no old pickup is sent, none on a trip from the campus); opening M32 from the inbox row or the push (`sheet: 'changes'`) is not built, the strip on the trip page is the way in; only the last change is read (a departure edit followed by a note edit shows the note edit's "other details" line, and Keep my seat acknowledges both); the pickup line appears only beside a departure, an arrival or a pin that moved. | apps/mobile/src/features/trip/screens/TripChangeSheet.tsx |
