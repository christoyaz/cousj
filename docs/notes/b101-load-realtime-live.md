# b101-load-realtime-live

B101, part 2d: the Realtime and live-location scenarios, local stack only. `load/k6/realtime.js` holds up to 2,000 sockets that join their private user topic and fails the run when fewer joins succeeded than sockets were asked for, when a join is refused or a socket closes early, or when the 95th percentile of the join is 1 s or more (design 01 §15.2; a token file with a member who has no token is refused before the run). `load/k6/live.js` has drivers send positions that Realtime fans out to three riders per session, and fails the run when a join fails, when a rider ends short of positions or any seen position has a gap in its numbering, or when the 95th percentile of the delivery is 1 s or more (positions lost at the very start or end of a rider's stream, up to about 10 %, are not seen). `tools/load/live.ts` plants fictitious live sessions and removes them (it refuses a Docker host or context named by the environment that is not the local one, and refuses to plant over an existing sessions file, which would lose the way to undo the first). Each script refuses every target but the local stack by itself (no staging pattern in either), and the runner refuses them on staging. What the local runs showed, including that Realtime carries the design rate of 40 positions a second in full once its counter's limit is 200 and closes the riders' channels with a visible error above about 50 a second, is in part 2e's evidence file.

## CHANGELOG

### Added

- B101: the Realtime connections and live-location fan-out load scenarios, and the tool that plants their fictitious sessions, for the local stack.

## AI-USAGE

| Date            | Step | What was done                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the Realtime and live scenarios and the session tool of part 2, cut from it. |
