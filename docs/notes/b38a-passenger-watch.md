# b38a-passenger-watch

The booked passenger's end of the live: topic (B38a; demo scene DS-07, "Karim's car moving on the map"). Part 1 of 2: the client module. The map marker, the hook and the screen are part 2.

Notes as built:

- `getWatchedSession` reads the trip's active `live_sessions` row (`id, trip_id, expires_at, ended_at`; `live_sessions_select` shows a passenger only an active session of a trip they are booked on, minus blocks). `parseWatchedSession` accepts one row of this trip that has not ended, or no row; anything else is a fault. The topic is `live:` and the row's own id: nothing the driver sends names a topic.
- `watchLiveCar(ports, handlers)` joins that private topic, parses each `pos` with `parseLivePos` (the driver's own send rule) and hands on the parsed copy, newest only (`seq` must grow within one session). It logs and keeps nothing.
- `live.ended` is a hint only: the driver may send any event name on a topic it writes to (08 L-1, review 17 Dec), so its payload is trusted for nothing. The watcher reads the row again; the row decides (a roster change leaves a new session and the watcher moves to its topic; an end leaves none and the watcher leaves). Reads are at most one in two seconds, so a flood of events is one read.
- A failed read changes nothing (the car stays), and nothing is reported for it; the watcher tries a failed read again three times (5, 10, 15 s) and gives up a read after 15 s; the caller calls `refresh()` on the trip's own signals (trip.updated, roster.changed, the trip becoming `in_progress`).
- A position is taken when it is later by (`ts`, `seq`): a driver who resumes sharing in the same session starts its count at 0 again at a later `ts` (Opus critique M1), while a replay or an older message is behind. A driver clock set back freezes the car until it catches up (accepted; the driver's own throttle forgets its last send after a set-back, so a seq-plus-one rule is an option for part 2). A channel the server closed (`CLOSED`) is not rejoined by realtime-js, so the next read joins the same session again (M2); a throwing port or handler is swallowed and a failed join is reported as `lost` (M3).
- Part 2 owes (this thread's list): the hook (`useLiveCar`: own staleness by the time a position was received, never the driver's `ts`; retries `refresh()` while the trip runs and no session is seen yet, since `start_trip` and `start_live_session` are two calls), the car marker in `RouteMap` (a circle layer, no new image; hidden while `status: 'starting'`), the wiring in `PassengerDayScreen`, the status strings "Last position 3 min ago", "Sharing ended", "Live location not shared for this trip", one shared watcher per trip (realtime-js hands a second watcher of the same trip on one client the first one's channel, so mount one and share it), and the live pickup range from `eta.stops` (needs the server to name the passenger's own stop; the screen matches stops by label today). The `live:` int cases of tools/realtime stay unrun in the cloud.

## CHANGELOG

### Added

- B38a: the passenger's watcher of the driver's live position (client module and strict session parser).

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the passenger's live-position watcher in api-client, tested. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                               | Recorded in full                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Tue 22 Dec 2026 | B38a | Decided by Claude: a passenger's watcher takes `live.ended` as a hint to read its session row again and never trusts the event's payload; the row names the topic and decides the end. | `packages/api-client/src/live-watch.ts` |
