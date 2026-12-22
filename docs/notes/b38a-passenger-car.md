# b38a-passenger-car

The driver's live car on the booked passenger's trip-day map (B38a; demo scene DS-07). Part 2b of 2b: the shared watcher, the hook and the M36 wiring. Part 2a (#640) added the car layer of the route map and the id guard.

Notes as built:

- `features/live/live-car.ts` holds what the app knows (`LiveCarState`), the pure `liveCarView(state, now)` and one shared watcher per trip (`subscribeLiveCar`, reference-counted: the last release closes it, because realtime-js hands a second watcher of the same trip on one client the first one's channel). Staleness counts from the time a position was received here, never from the driver's `ts`; a session that is gone clears the car at once and reads "Sharing ended" only after 20 s (a roster change ends the session and the driver's app starts the next one a few seconds later, so the first seconds are no end); a trip whose row showed no session for 30 s reads "Live location not shared for this trip". The row is read again every 10 s for the first minute after the last change while no session shows (`start_trip` and `start_live_session` are two calls; a lost session is read again fast too), then every 30 s, and once a minute while a session shows (an expired session sends no `live.ended`).
- `useLiveCar(tripId, enabled, readKey)` runs while the trip is `in_progress` and the seat is `confirmed` or `boarded` (a no-show or disputed seat is shown no session by `rls_can_watch_live`); `readKey` is the trip object, so each trip.updated, roster.changed and return into view (all of which read the trip again) read the session row again too, and so does the app coming back to the front. Its own 5 s clock counts "Last position N s ago" up. `PassengerDayScreen` takes the result as `car`: the marker goes to `RouteMap`, the line replaces "On the way · live" when stale (grey dot), ended or not shared.
- The grey dot of "Last position" uses `colors.outline` (07 names `map.stale`, which only `src/map` may read). "Sharing ended (time limit)" is not built: it needs the end reason, which the watcher deliberately never reads from the `live.ended` event (the driver can send any payload on its topic).
- The `live:` int test of the watcher (#640) ran in CI; nothing here was seen on a device.
- Still owed: the live pickup range from `eta.stops` (the server must name the passenger's own stop; the screen matches stops by label), boarding by code is another thread's, the car's own drawing and heading (07 §5.3), the car after the passenger's own drop-off.

- A session that shows but has sent no position yet keeps the line "On the way · live" however long it is silent (05 M36 and 04 §5.7 give no words for "never received one"); only a position that arrived and then went quiet greys.

## CHANGELOG

### Added

- B38a: the booked passenger sees the driver's car move on the trip-day map, with its status line ("Last position 3 min ago", "Sharing ended", "Live location not shared for this trip").

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the passenger's live car (shared watcher, hook, M36 status line). |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                   | Recorded in full                            |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Tue 22 Dec 2026 | B38a | Decided by Claude: the passenger's car greys and the line counts up from the time a position arrived on the phone, never from the driver's clock; "not shared" shows after 30 s of a running trip with no session, and "Sharing ended" after 20 s without one once one was seen; a session with no position yet stays "On the way · live". | `apps/mobile/src/features/live/live-car.ts` |
