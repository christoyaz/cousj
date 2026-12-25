# b101-load-live

B101, part 2d-ii-b: the live-location k6 script on the local stack. `load/k6/live.js` has one virtual user for each member of each planted session (the sessions file of `tools/load/live.ts`, part 2d-ii-a): the driver sends `pos` broadcasts on its private `live:<session>` topic and its riders receive them, over the local Realtime. It counts the positions sent, received and missed (a gap in the driver's own numbering seen by a rider) and times each delivery from the driver's own timestamp. The run fails when a member fails to join or its socket is closed early, when Realtime sends a word about the topic other than a join answer, a position or a presence state (a closed channel or a limit reached), when a rider receives fewer than 90 % of the positions of the run, when a position is missed, when the 95th percentile of the delivery is 1 s or more (design 01 §15.2), or when a connect takes 10 s or more. Smoke is 10 positions a second for 20 s, peak 40 a second (400 drivers every 10 s) for 120 s, or `--rate` 1 to 1,000 spread over the sessions. The heartbeat starts once the socket is open, and a socket the server closed sends nothing more. The script refuses every target but the local stack by itself, a sessions file without a session, a session without a rider, a session id that is not a uuid, a member without a token and a rate so low for the number of sessions that no position would be owed. The rate is rounded to a whole millisecond between sends, so the number of positions sent (`pos_sent`) is the figure to quote, not the rate asked for. Nothing here starts a run.

## CHANGELOG

### Added

- B101: `load/k6/live.js`, the live-location fan-out scenario on the local stack, with the tests that load it under a stand-in for k6.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the live-location k6 script, with the Realtime review lessons built in. |
