# b38-contest-read

B38, part 1 of "Withdraw the contest" (the screen is part 2): the client can read the contests a member may see on a trip, and the wrap-up's view model knows which seat offers a withdrawal and which mark is closed for good. No screen change yet.

Notes as built:

- `getTripContests` (api-client `trip-incident.ts`, parsed by `parseTripContests` in `@cousj/schemas`) reads the `disputes` table for one trip: `id,trip_id,booking_id,subject,opened_role,status`, `status in ('open','withdrawn')`. No reason, note or user column is read. RLS (02 §6.8.2, and the late-arrival arm of migration 20261222150000) already decides who sees a row; no policy, grant or matrix cell changes. A row that is not a member's contest (a system dispute, another subject) is kept only while open, as `other`/`system` (the seat is still under review for it); a decided row is left out; a malformed row or a row of another trip makes the read a fault, never a shorter list.
- `wrapUpView` takes `contests`. A seat that reads `disputed` gets `withdraw: { disputeId }` only when an open contest of that booking was opened by the viewer's own side (`opened_role`); the driver's late-arrival contest (the trip's, no booking) goes on the first seat whose mark is under review. A withdrawn row closes the mark: no contest link on it (the server allows one contest per mark, ever: `open_contest` and `open_late_contest` refuse a mark that has any dispute, pgTAP 39 and 74), and a withdrawn row hides the open row of the same dispute. A withdrawn contest is over whatever else the phone knows: the mark that "was sent from this phone" and an older read that still says `disputed` both read as the plain mark (the side that marked tells the status), so a lost answer or a failed re-read of the result never leaves "Under review" on a seat. Not when another dispute is still open on the booking (a system one after a conflicting report): the seat stays under review then. Known low: if the disputes read fails too, the phone keeps what it remembers until the trip day is opened again.
- Nothing calls these yet: part 2 (host, sheet, confirmation, strings, design 05 M41) uses them.

## CHANGELOG

### Added

- B38: the client reads the contests a member may see on a trip, and the trip's result knows which one can be withdrawn.

## AI-USAGE

| Date            | Step | What was done                                                                                                       |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the read of a trip's contests and the withdraw offer in the wrap-up view, test-first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B38 | Decided by Claude (technical; B38 leftovers): the withdrawal needs the dispute id, which the wrap-up does not carry, so the app reads the member's own `open` and `withdrawn` `disputes` rows through RLS (no policy or matrix change); a withdrawn row closes that mark to new contests, since the server allows one per mark. | 05 M41           |
