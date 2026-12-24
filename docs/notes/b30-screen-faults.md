# b30-screen-faults

Faults found by reading the search, pin and trip screens against the design, each with a test.

Notes as built:

- M22 says why Search is off for a time already passed today, or past the 7 × 24 h horizon on the last day, instead of sending it to be refused. With no time yet, the picker opens 5 minutes ahead, since the current minute is already past.
- Android run 51509266795 (home-01): the picker opened at the current minute, so taking the time shown was already past, and the app answered with the driver's "published up to 7 days ahead" sentence. The picker lead above and `errors.horizon_exceeded.past` cover it.
- A passenger's search and Post my request word the horizon refusal as "Choose a time within the next 7 days." (`find.error.tooFar`).
- M16 (Offer a ride) says on the field when the last day's time is past 7 × 24 h, instead of leaving Publish to be refused.
- M22's Back (and Android's) from a campus list opened over the trip step returns to that step.
- M17 opens at full height with a screen reader on, or when the map cannot load, and then shows "Map unavailable" (05 M17).
- M26, booked passenger: the bar is "Message {name}" (S0-110) and "Cancel my seat" is a red row at the foot of the sheet. `late-passenger-cancel.yaml` scrolls to it; the flow has not been run since.
- With no map, a row of Common spots or Recent, and "Use my location", set the point directly; the explainer is drawn over "Map unavailable".
- TimeField keeps an open Android time dialog's value and callbacks, so M22's 30 s clock does not reset the dial.
- M26: after a failed read of the chats, "Message {name}" stays on and a press reads them again.
- Not checked on a device.

## CHANGELOG

### Fixed

- B30, B31, B32: search no longer sends a time the server refuses, Back from the campus list keeps the search, the pin page works with a screen reader or without a map, and a booked passenger can message the driver from the trip.

## AI-USAGE

| Date            | Step | What was done                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B30  | Cloud thread (Claude Sonnet): checked the search, pin and trip screens, fixed five faults, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B30 | Decided by Claude: the time picker on M22 opens 5 minutes ahead when no time is chosen. Fixture clocks in the WhereToScreen and FindRoute tests are set before the times they pick; their assertions are unchanged. | this note        |
| Thu 24 Dec 2026 | B31 | Decided by Claude: S0-110 is built now that the trip day screens exist: a booked passenger's bar is "Message {name}", and "Cancel my seat" is a destructive row at the foot of the sheet, as S0-110 gives it.       | this note        |
