# b38b-eta-source

B38b: the trip day says where its arrival times come from (05 M36), with a component check of airplane mode.

A booked passenger reads « Estimate without live traffic » under the trip card while any estimate shows (the pickup
range, their own stop's time, the late line), or « Includes traffic » when the live message's `eta.src` is `traffic`
(X2, parked, so no member sees it yet). The driver reads « Estimate without live traffic » under the next stop: those
times are the planned ones. Nothing shows once the trip is over or where no estimate is on screen.

As built, against 05 M36: the read model has no `eta_source` field; the source comes from the live message alone, and
a planned time is always an estimate. The trip card outside the trip day (M11, M23, M26) carries no label.

Airplane mode: a component test covers a passenger offline (the last live range, its source and the age of the last
position stay). The Maestro proof is still owed: airplane mode cuts nothing over adb, so it needs a phone on the LAN.

## CHANGELOG

### Added

- B38b: the trip day says whether an arrival time includes traffic.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B38b | Cloud thread (Claude Sonnet): the arrival time's source label on M36, test first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                | Recorded in full              |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Sat 26 Dec 2026 | B38b | Decided by Claude: the source label sits on the trip day only, one caption for the screen's estimates; the source is read from the live message, as the read model has no `eta_source`. | docs/notes/b38b-eta-source.md |
