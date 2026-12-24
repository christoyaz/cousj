# b43-retention-consents

The nightly job deletes the consents of deleted members 12 months after the deletion (B43).

## CHANGELOG

### Added

- B43: the consents of a deleted member are deleted 12 months after the account deletion.

### Changed

- B43: the design and the data inventory say chats become read-only a week after the trip, as the app and the privacy
  notice already do (they said 24 h).

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the consents step of the job; chat read-only period in the docs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                     |     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B43 | Decided by Claude: the consents of a deleted member are dated by the audit row `account.deleted` (the account is gone by then, and a member with nothing granted gets no withdraw row). No audit row, or an account or profile still there, means nothing is deleted. 12 months are Beirut calendar months, as for the other 12-month steps. |     |
| Thu 24 Dec 2026 | B43 | Decided by Claude: the 12-month purge of `audit_log` (with its checkpoint) stays deferred; nothing is due before late 2027. When built, it must keep an `account.deleted` row while that member still has consents.                                                                                                                          |     |
