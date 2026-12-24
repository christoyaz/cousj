# b38-day-from-campus

B38, the driver's trip day on a trip from a campus (the High fault N1 of the second deep check of trip day, 24 Dec; `audits/screens-trip-day-second-24dec.md`).

Notes as built:

- From a campus everyone boards at the campus (03: the pickup time is the departure; 05 M36 "Driver actions", DS-07). The server stores a seat's stop on its drop-off (`b33_accept`), so `driverDay` looked for the seat on a pickup stop that a trip from a campus does not have: the driver never got the code field, « I'm here » or « Absent », a passenger who did not come could not be marked, and nobody could earn the Verified mark. `driverDay` now takes the campus (origin) stop as the pickup point of every seat of a trip from a campus. It is the next stop while a seat still needs the driver there (waiting, reached, or boarded by the passenger with its code open), the seat not reached yet first; then the next stop is the first drop-off with no button, as before. The campus is never listed as a stop with no one to wait for.
- The existing test `a stop to drop off has no button` expected `none` for a confirmed seat of a trip from a campus: it pinned the fault. It now expects the buttons at the campus (it asks for more, not less) and a drop-off with none.
- A seat that reported the driver (`driver_no_show`) is released by the server: to a campus it leaves with its stop, from one its seat stays, so it is left out at the campus and does not hold the next stop for the others. At a campus shared by several seats the seat not reached yet comes first, then the first still waiting, as at any shared pickup (a passenger who is there waits behind one who is late until that one boards or is marked absent).
- No server change: the second check walked a trip from a campus on a local stack and the server accepted « I'm here », the pickup code and « Absent » (`absentOpensAt`, the pickup + 5 min). The passenger side already shows the pickup code and « Driver didn't come » for a seat of a trip from a campus.

## CHANGELOG

### Fixed

- Trip day, driver: on a trip from a campus the code field, « I'm here » and « Absent » now show for the passenger waiting at the campus.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the driver's buttons at the campus on a trip from it (N1). |
