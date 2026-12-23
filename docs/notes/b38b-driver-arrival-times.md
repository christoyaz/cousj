# b38b-driver-arrival-times

B38b: the driver's sharing task sends the arrival time of each stop still ahead (04 §5.6). The passenger's pickup range
and "Running late" follow. Not tried on a phone.

## CHANGELOG

### Added

- B38b: while sharing, the driver's phone asks `eta-live` every 60 s or 500 m and broadcasts each stop's arrival time,
  using the observed pace after five minutes on the road.

## AI-USAGE

| Date            | Step | What was done                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B38b | Cloud thread (Claude Sonnet): the driver's arrival times, the call, the parse. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                          | Source  |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Wed 23 Dec 2026 | B38b | Decided by Claude (technical): the phone sends every passenger seq (1 to 5) and the server routes those still pending, so no second read is needed. The observed pace needs 5 minutes and 60 s of free-flow road, leaves out the time stood at a stop (and the dwell of one passed without standing), and is measured again from a new session's first answer. Without an answer the last one is counted down and marked `model`. | 04 §5.6 |
| Wed 23 Dec 2026 | B38b | Decided by Claude (security review): stop times are sent while the start zone hides the driver's position, as 04 §5.4 and 08 L-4 say. A booked passenger could narrow the start within the zone from them with a router (not demonstrated); accepted as designed.                                                                                                                                                                 | 04 §5.4 |
