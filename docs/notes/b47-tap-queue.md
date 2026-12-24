# b47-tap-queue

B47, the offline half: the in-memory queue for arrival taps made without network. The trip day uses it in the
next part.

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the queue of arrival taps, with its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by Claude: only the arrival taps of 05 §9.1 wait, in memory, in the order tapped, with their event id. A tap is kept when its send got no answer and is retried every 10 s and when the network is back; a sign-out drops it. A refusal also drops the trip-wide Arrived behind it. X7 brings the durable one. | This note        |
