# b15-demo-times

The demo's morning departures fit the drive times of the real routes (B15).

## CHANGELOG

### Changed

- B15: in the demo data, Karim's Monday and weekly trip leave at 07:20, his trip T1 at 07:05 and the other Monday driver at 07:15, with those promises unchanged; the demo-day trip now promises 55 minutes after it leaves, so all of them hold on the real routes.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B15  | Claude Code (Sonnet), Opus reviews on the PR: demo departure times, tests and script |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                         | Recorded in full     |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Sun 27 Dec 2026 | B15 | On the route server's times read on staging (27 Dec, graph 20261226), all five demo promises were missed. Departures move earlier and the demo-day trip promises 55 min, not 50; other promises, scenes, people, places and the traffic factors stay. Asked for by the student's PC manager on PR 1248 (27 Dec). | demo script §8.1 (6) |
