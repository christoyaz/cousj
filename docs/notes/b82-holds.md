# b82-holds

The test wallet's holds, kill switch and closing at deletion (B82, part 2). Nothing places a hold yet.

## CHANGELOG

### Added

- B82: the test wallet can set a seat's price aside, settle it once, give everything back when switched off, and close a deleted member's wallet. Not used yet.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B82  | Cloud thread (Claude Sonnet 5.6): holds and the kill switch, tests first, reviewed by Claude Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| Sat 26 Dec 2026 | B82 | Claude: a ride uses the wallet only when both members are demo members; each gets US$20.00 the first time. The kill switch is a trigger. `svc.delete_account` is re-created with one call that closes the wallet, after its seats end (so a ride taken is paid) and before its first audit entry (the ledger's lock comes first); a trigger on `profiles` covers other routes. Closing never waits for the ledger's lock (a busy ledger refuses that member until the job's next run), since the job holds the audit lock across members. No audit row of their own: the setting change and the journals are the record. | design 02 §6.12.4 |
