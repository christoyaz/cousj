# b47-connection-check

B47, the offline half, first part: the app knows when its requests get no answer. The strip comes in a second part.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the offline check on the client's fetch, and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by Claude: no connectivity library. Offline means a request of the app got no answer (or was given up on) and a check of Auth's health 3 s later got none either; any answer ends it, and the check repeats every 10 s in the foreground. So a server that is down also reads as offline, and a lost network shows at the next request or return to the app. | This note        |
