# b21-deletion-and-inbox-flows

The phone flow for account deletion (priv-03), and the inbox flow made able to run on the Android lane.

## CHANGELOG

### Added

- B21: the phone flow `privacy/delete-settle-first` (priv-03): a deletion with an open disagreement is scheduled.

### Fixed

- B21: `notifications/inbox-routes` can now run on the Android lane: the lane makes the trip change the flow opens.

## AI-USAGE

| Date            | Step | What was done                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the priv-03 phone flow and the inbox flow's setup, checked on a local stack. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sat 26 Dec 2026 | B21 | Decided by Claude: priv-03 and notif-01 join the `core` phone suite. notif-01 gets its trip change from SQL the lane runs after the reset (the driver's own `update_trip`), since each attempt starts from a fresh reset and no earlier flow can leave one in the inbox. | this row         |
