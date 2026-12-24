# b47-offline-banner

B47, the offline half, second part: the app says when it cannot reach its server (05 §4.1 S-OFF).

## CHANGELOG

### Added

- B47: an offline strip on Home, Trips, Requests, Chats, a chat and Profile while the app cannot reach the server.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): `OfflineNotice` on six screens and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by Claude: the strip's "updated HH:MM" is the last answered read or write of the app, not each screen's own. Left for later: reading a screen again when the network returns (05 §9.1), the strip on trip screens and the inbox, disabling server actions, and the queue for arrival taps. | This note        |
