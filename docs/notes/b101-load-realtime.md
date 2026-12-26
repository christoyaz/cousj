# b101-load-realtime

B101, part 2d-i: the Realtime k6 script on the local stack. `load/k6/realtime.js` has fictitious members each hold a WebSocket to the local Realtime and join their own private `user:<uid>` topic, the one the app joins at start-up. It measures the time from the socket's open to the join's answer (design 01 §15.2: under 1 s) and counts a refused or unanswered join, a channel the server drops after a good join and a socket it closes before the hold ends (the heartbeat starts once the socket is open, so a socket that never opens is a failed join, never a silent retry, and a connect that takes 10 s or more fails the run); the run fails when fewer joins succeed than sockets were asked for, when any join fails, when any socket closes early or when the 95th percentile of the join is 1 s or more. Sockets: 50 by default for smoke (10 s ramp, 10 s hold) and 500 for peak (60 s and 60 s), up to the design's 2,000 with `--connections`; the 35 members at most share them, so a member holds several. A token file whose member has no token is refused before the run. It refuses every target but the local stack by itself, the runner already does too. The live-location script and its setup tool follow; nothing here starts a run.

## CHANGELOG

### Added

- B101: `load/k6/realtime.js`, the Realtime connection scenario on the local stack, with the tests that load it under a stand-in for k6.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the Realtime k6 script for the local stack, rebuilt from the old combined branch. |
