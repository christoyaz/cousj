# b47-queued-taps

B47, the offline half: the arrival taps made without network wait and send themselves.

## CHANGELOG

### Added

- Trip day without network: Arrived, I've arrived, Absent and Driver didn't come wait and are sent when the network is back.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the queue of arrival taps made offline, and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by Claude: only the four arrival taps of 05 §9.1 wait, in memory, with their event id and tap time. A tap is kept when its send got no answer; it is retried every 10 s and when the network is back, and a sign-out drops it. A refusal shows on the trip. Closing the app loses the queue until X7's durable one. | This note        |
