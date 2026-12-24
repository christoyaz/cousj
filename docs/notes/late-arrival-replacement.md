# late-arrival-replacement

B38c: the 15-minute replacement of the arrival instant (03 §3.10, T-LATE-5).

## CHANGELOG

### Fixed

- B38c: a better arrival evidence within 15 minutes is now taken (a campus geofence after the driver's tap; the driver's « Arrived » after a passenger's tap or the auto-close). A recorded lateness is only ever raised by it.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B38c | Cloud thread (Claude Sonnet): T-LATE-5 built test first in `report_arrival` and `evaluate_late`. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Affects  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| Thu 24 Dec 2026 | B38c | Decided by Claude (technical): the 15 minutes of T-LATE-5 run from `trips.arrived_at`. Only a trip-level call on an arrived `to_campus` trip that outranks what `A` came from is taken; the same or a lower priority stays `invalid_state`. A mark that is disputed or decided freezes the figures. The trip's status, `arrived_at` and `arrival_source` do not change. A seat its passenger completed by their own tap stays unmeasured (no figure, mark or notice), as `57-late-marks` already pins. | 03 §3.10 |
| Thu 24 Dec 2026 | B38c | Decided by Claude (after review): after the auto-close, an arrival whose device time is not believed (a tap or geofence queued offline) keeps the current figures, so a reconnection time never makes a late mark. Residual: after a passenger's tap such a call can still set the trip's `late_status` (no seat figure).                                                                                                                                                                              | 03 §3.10 |
| Thu 24 Dec 2026 | B38c | Decided by Claude (security): a replacing geofence needs the evidence the phone's detector sends. Accepted limit: that evidence is the client's own and stays forgeable by a driver who calls the RPC by hand.                                                                                                                                                                                                                                                                                         | 03 §3.10 |
| Thu 24 Dec 2026 | B38c | Decided by Claude (technical): within the 15 minutes a replacing arrival may raise a recorded lateness, never lower it, on the trip or any booking, and never voids or shrinks the mark. A late mark is corrected by one route, the driver's contest, where staff decide.                                                                                                                                                                                                                              | 03 §3.10 |
| Thu 24 Dec 2026 | B38c | Decided by Claude (after review): a replacing geofence also needs a device time the server believes (§3.9), so a late or missing device time never makes a late mark. Accepted limits: a phone whose clock runs ahead is measured at the receipt time (the driver can contest); what a client reports about its own arrival can be made up, and once a lateness is recorded a later arrival only raises it.                                                                                            | 03 §3.10 |
