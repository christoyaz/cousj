# b47-offline-banner

B47, the offline half: the app knows when it cannot reach its server and says so (05 §4.1 S-OFF).

## CHANGELOG

### Added

- B47: an offline strip on Home, Trips, Requests, Chats, a chat and Profile while the app cannot reach the server.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the offline check, `OfflineNotice` on six screens, their tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by Claude: no connectivity library. Offline means a request of the app got no answer (or was given up on) and a check of Auth's health 3 s later got none either; any answer ends it, and the check repeats every 10 s in the foreground. So a server that is down also reads as offline, and a lost network shows at the next request or return to the app. "updated HH:MM" is the last answered read or write of the app, not each screen's own. Left for later: reading a screen again when the network returns (05 §9.1), disabling server actions, and the queue for arrival taps. | This note        |
