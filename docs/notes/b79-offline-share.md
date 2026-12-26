# b79-offline-share

With the emergency screen on (it is off), Share trip details still works when the network is gone: the trip's share card is read while there is network and held in memory only.

## CHANGELOG

### Added

- B79: share the trip details with no network (switched off with the rest of X5).

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B79  | Cloud thread (Claude Sonnet): the share card kept in memory for Share, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                           | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B79 | Decided by Claude (technical). Offline share uses a card held in memory, never on disk, since it names people; it can be out of date by what changed after it was read. A server refusal drops it. | 05 M50           |
