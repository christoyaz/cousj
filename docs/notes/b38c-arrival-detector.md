# b38c-arrival-detector

B38c, the app half of automatic arrival (DS-07), part 1 of 2: the api-client call and the on-device detector (04 §6.1, §6.2, §6.6). Foreground only: the detector reads the fixes the live task already gets while sharing; no background location, no OS geofence (08 L-2).

Notes as built:

- `reportGeofenceArrival` (api-client): source `geofence`, always trip-level, `confirmEarly` never sent. `ArrivalEvidence` is written key by key from the whitelist (02 §6.10.2), so a coordinate cannot ride along; a test sends an extra property and sees it dropped. The tap's `reportArrival` also takes evidence now (the app still sends none).
- `arrival-detector.ts` is a pure function over fixes. The circle is 300 m round the campus point (`arrival.campus_fallback_radius_m`); the campus outline is not sent to the app yet (`start_live_session` carries no geofence), so every campus is the fallback circle for now. The thresholds are the 04 §6.1 defaults as constants (accuracy 50 m, dwell 60 s and 40 m, 3 fixes over 30 s); the app reads no `arrival.*` setting yet.
- Transit (3 fixes over 30 s) also needs the confirming fix itself to have moved on (over 40 m from the dwell anchor). Read literally, 04 §6.1(b) would confirm a car that sat in a gate queue for 30 s (fixes come every 10 s), which 04 §6.6 says must give no event; a car that drove into the queue and waits is no different; a car that parks is confirmed by the dwell at 60 s. `confirmedAtMs` is the confirming fix's own time, so the server's `A = client_ts - dwell_s` is the entry however late the fix was delivered (04 §6.1 says "now"; the fix time is the same moment on one clock). `mockedSeen` and `teleportSeen` last the whole session (the detector is made per trip); the jump rule (over 55 m/s) judges only fixes 5 s or more apart, since two fixes each sure to 50 m cannot read 55 m/s apart by noise over 5 s. A (0, 0) or out-of-range fix is dropped as the throttle drops it; a repeated or out-of-order fix counts for nothing.
- `live-task` feeds every fix to the detector before and apart from the throttle, with the device clock, Android's mock flag (it sits on the location object, not on its coords) and the speed. A detector or callback that throws never stops a position going out. The mock flag and speed are read by the detector only: they are not sent (04 §5.4).
- Owed, part 2 (built, saved in `lanes/B38c-app/part-2`): read the trip's campus point (`readArrivalTarget`), hand the detector to the task from `beginLiveSharing`, report the confirmed arrival and stop sharing on the server's answer, keep sharing and ask the driver's yes when the server answers `confirm_early_required` (the early prompt reuses M36's), retry a network fault three times with one key, and treat the live.ended the server sends for the arrival as no stop of its own.
- Owed after part 2: the « Arrived at {campus}? Tap to confirm » local notification on the first inside fix; the campus outline in the `start_live_session` payload; a durable queue for a report made offline (04 §6.4); a phone run of the detector.

## CHANGELOG

### Added

- B38c: the driver's phone can now work out that the car has reached the campus (a 60-second stop, or driving on for 30 seconds, inside a 300 m circle) and has an api-client call to report it; wiring it into Start trip follows.

## AI-USAGE

| Date            | Step | What was done                                                                                                |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): reportGeofenceArrival, the pure arrival detector and the live task feeding it. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full                      |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical; B38c app part 1): until the campus outline reaches the app, every campus is watched as the 300 m circle round its point (04 §6.1's fallback), and the thresholds are constants equal to the 04 §6.1 defaults. A broader polygon needs the `start_live_session` payload to carry `campuses.geofence` (a database change, its own PR). Transit needs the confirming fix to have moved on (04 §6.6 over §6.1(b)'s letter). The detector flags a mocked fix and a jump of more than 55 m/s and never blocks on them; the server decides what a flag is worth. | `docs/notes/b38c-arrival-detector.md` |
