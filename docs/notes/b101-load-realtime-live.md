# b101-load-realtime-live

B101, part 2d: the Realtime and live-location scenarios, local stack only. `load/k6/realtime.js` holds up to 2,000 sockets that join their private user topic and fails the run when a join is refused or slower than 1 s (design 01 §15.2). `load/k6/live.js` has drivers send positions that Realtime fans out to three riders per session, and fails the run when a position is lost. `tools/load/live.ts` plants fictitious live sessions and removes them. Each script refuses every target but the local stack by itself (no staging pattern in either), and the runner refuses them on staging. What the local runs showed, including that Realtime dropped positions above about 30 to 40 a second, is in part 2e's evidence file.

## CHANGELOG

### Added

- B101: the Realtime connections and live-location fan-out load scenarios, and the tool that plants their fictitious sessions, for the local stack.

## AI-USAGE

| Date            | Step | What was done                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the Realtime and live scenarios and the session tool of part 2, cut from it. |
