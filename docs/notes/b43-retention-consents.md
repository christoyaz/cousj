# b43-retention-consents

The design and the data inventory say chats become read-only a week after the trip, and the audit log purge stays
deferred (B43). The consents step itself is `b43-retention-consents-reports`'s.

## CHANGELOG

### Changed

- B43: the design and the data inventory say chats become read-only a week after the trip, as the app and the privacy
  notice already do (they said 24 h).

## AI-USAGE

| Date            | Step | What was done                                                        |
| --------------- | ---- | -------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the chat read-only period in the docs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                            |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B43 | Decided by Claude: the 12-month purge of `audit_log` (with its checkpoint) stays deferred; nothing is due before late 2027. When built, it must keep an `account.deleted` row while that member still has consents. |     |
