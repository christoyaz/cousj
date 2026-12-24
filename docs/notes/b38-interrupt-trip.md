# b38-interrupt-trip

B38, the driver can end a running trip from the trip day (03 TR-7, `interrupt_trip`; the api-client call existed and no screen used it). Found by the step check of 23 Dec. The same PR carries the draft of the Google Play foreground-service text, which the student's decision of 23 Dec shapes.

Notes as built:

- `InterruptTripHost` (sheet + write, beside the trip day like Absent's sheet) opens from a text button "Interrupt trip" at the end of M36's half-height list, shown only while the trip runs (`driverDay.bar` is `navigate` or `start_running`, the latter when the clock started the trip and the driver has not tapped Start trip: a breakdown still ends it). `InterruptSheet`: "What happened?" with the four reasons as radios (one required), the consequence line of TR-7 for the chosen one, an optional note (500, trimmed; empty sends none), "Interrupt trip" over "Keep driving". `useInterruptTrip` sends one `interrupt_trip` per ask under 05 §4.4's 10 s, with one event key per ask (kept across a retry of the same ask, new for an edited one); a tap while it runs sends nothing. A refusal stays in the sheet; on success `TripDayRoute` reads the trip again (new optional prop `onChanged` on `TripDayScreen`), and its existing effect ends sharing once the day reads as over.
- No migration, no matrix change. The api-client call and the schema were already on main. Nothing was seen on a device.
- Owed (found in the critique): the server keeps the note only for the three reasons that open a dispute; for `other` it is validated but not stored (`interrupt_trip`, B38), so the sheet's note is lost for Other: a server follow-up, not changed here.
- Owed: the Urgence link (M50) for Accident and Emergency, with `features.urgence` (X5, off); the passenger's side of an interrupted trip is the existing trip-cancelled notice and the wrap-up.
- `docs/runbooks/play-foreground-service-declaration.md` is a DRAFT for the student to approve; nothing is submitted. It says what the design says: sharing ends by arriving or interrupting the trip (and the other rules below), never by a Stop button, and the notification has no Stop action. Checked against the code: a driver can cancel only a trip that has not started (03 TR-5), and no one cancels a running trip, so the text says that and lists the real ends instead (arrival or last drop-off, interrupt, completion, the time limit, suspension or ban, the administrator's switch; sign-out and closing the app stop the phone's sending but are not rules of the session). The student's wording "cancelling" cannot hold once sharing runs: the question goes back to the student with the draft.

## CHANGELOG

### Added

- B38: the driver can interrupt a running trip from the trip day, with a reason.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B38  | Cloud thread (Claude Sonnet): "Interrupt trip" on the driver's trip day, test-first; Play text draft. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B38 | Decided by the coordinator on Claude's recommendation (product, B38 leftovers): "Interrupt trip" is a driver action on M36 while the trip runs, with the four reasons of TR-7, an optional note and one confirmation; the Urgence link waits for `features.urgence` (X5, off).                              | 05 M36           |
| Wed 23 Dec 2026 | B38 | Decided by the PC manager on the student's delegation (S0-144, Google Play): a driver ends live sharing by arriving, cancelling or interrupting the trip, with no Stop button (as 03 §3.16 says); the Play foreground-service text is written as a draft the student approves before anything is submitted. | 08 L-5           |
