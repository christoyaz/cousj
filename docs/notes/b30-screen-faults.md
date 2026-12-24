# b30-screen-faults

Faults found by reading the search, pin and trip screens against the design, each with a test.

Notes as built:

- M22 says why Search is off for a time already passed today, or past the 7 × 24 h horizon on the last day, instead of sending it to be refused. With no time yet, the picker opens 5 minutes ahead, since the current minute is already past.
- M22's Back (and Android's) from a campus list opened over the trip step returns to that step.
- M17 opens at full height with a screen reader on, or when the map cannot load, and then shows "Map unavailable" (05 M17).
- M26, booked passenger: the bar is "Message {name}" (S0-110) and "Cancel my seat" is a red row at the foot of the sheet. `late-passenger-cancel.yaml` scrolls to it; the flow has not been run since.
- With no map, a row of Common spots or Recent, and "Use my location", set the point directly; the explainer is drawn over "Map unavailable".
- TimeField keeps an open Android time dialog's value and callbacks, so M22's 30 s clock does not reset the dial.
- Home ignores a last position more than 0.5° (some 50 km) from every campus (it framed neither), and reads the map settings again when the connection comes back after a failed first read.
- Not checked on a device.

## CHANGELOG

### Fixed

- B30, B31, B32: search no longer sends a time the server refuses, Back from the campus list keeps the search, the pin page works with a screen reader or without a map, Home frames the campuses from abroad and draws the map after an offline start, and a booked passenger can message the driver from the trip.

## AI-USAGE

| Date            | Step | What was done                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B30  | Cloud thread (Claude Sonnet): checked the search, pin and trip screens, fixed five faults, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B30 | Decided by Claude: the time picker on M22 opens 5 minutes ahead when no time is chosen. A fixture clock in the WhereToScreen test moved before the time it picks; its assertions are unchanged.               | this note        |
| Thu 24 Dec 2026 | B31 | Decided by Claude: S0-110 is built now that the trip day screens exist: a booked passenger's bar is "Message {name}", and "Cancel my seat" is a destructive row at the foot of the sheet, as S0-110 gives it. | this note        |
