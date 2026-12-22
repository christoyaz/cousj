# b38c-arrival-wiring

B38c, the app half of automatic arrival (DS-07), part 2 of 2: Start trip hands the detector to the live task, the confirmed arrival is reported, sharing stops on it, and an arrival the server finds early is left to the driver's yes (04 §6.1, §6.4). `features.live_location` stays off (its own PR); a driver with it off never gets a live session, so nothing here runs.

Notes as built:

- `beginLiveSharing` reads the trip's campus (`readArrivalTarget`: `getTrip` and `listCampusPoints`, a trip to the campus only, the 300 m circle round its point) beside `start_live_session`; it holds sharing back for 3 s at most, then the task starts with no detector. The 3 s run from when the read starts, beside the session call, so on a slow network a read that would have finished after the session answered is cut and automatic arrival is lost for that sharing session (the tap still works). A read that fails or is slow, a trip from the campus or a campus with no point leaves the task with no detector: the driver's Arrived tap is the evidence (04 §6.4).
- A confirmed arrival is sent with `reportGeofenceArrival`: one key per begin, the confirming fix's time, the buckets and flags. On success sharing ends quietly (no « stopped » notice). The `live.ended` the server sends for that arrival, which can reach the app before the report's answer, is treated as no stop of its own while a report is out or done.
- `confirm_early_required` (an arrival before `departure_at` plus the early margin): sharing goes on and `liveEarlyArrival(tripId)` is true; the trip day screen shows M36's existing early prompt (« confirm early »), whose yes is a `driver_tap` with the confirmation. `useLiveSharing` carries `earlyArrival`; it clears when the trip's sharing is ended by the app or begins again (not when sharing stops by itself at the cap).
- A network or timeout fault is sent again a minute later, three times in all: the first event again, with its key and its time, never a new one (a new one would carry a longer dwell, which the server caps at 120 s, and would move the arrival later). Any other refusal ends the attempts; the driver's tap decides. That includes `too_early` (a confirmation before `departure_at`, for example at a pickup inside the circle): detection is off for the trip afterwards. The third try is received over 120 s after the stamp, so the server then measures from receipt (`arrival.client_ts_trust_s`, see the server note). The `live.ended` of the arrival is silenced only while a report is out, and only the `ended` kind, never the time limit.
- Owed: the « Arrived at {campus}? Tap to confirm » local notification on the first inside fix (04 §6.1); the campus outline in the `start_live_session` payload (a database change; until then every campus is the 300 m circle); a durable queue that survives an app restart (04 §6.4); a phone run of the whole path; the console label for the geofence source (06 §9.4); the `evaluate_late` fallback for seats dropped one by one (its own database PR, design 03 §3.16 stays).

## CHANGELOG

### Added

- B38c: when the driver's phone works out that the car reached the campus, the trip is marked arrived by itself and location sharing stops; if the arrival looks early, the driver is asked to confirm it.

## AI-USAGE

| Date            | Step | What was done                                                                                        |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): the app half of automatic arrival wired into Start trip (part 2 of 2). |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full                    |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical; B38c app part 2): a geofence arrival that failed on the network is sent again as the same event with the same key, up to three tries a minute apart (04 §6.4's queue replays the event), and an arrival the server finds early is not retried: the driver's confirmation is the fallback, shown with M36's existing early prompt, since the phone cannot confirm for the driver. | `docs/notes/b38c-arrival-wiring.md` |
