# b43-retention-signin-log

## CHANGELOG

### Added

- Privacy: the sign-in service's log (e-mails and client addresses) is now deleted after 30 days by the nightly job.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the sign-in log step of the nightly job. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                             |     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B43 | Decided by Claude: the 30 days of the sign-in log are 720 hours, and an entry with no date is deleted, since it can never be shown to be younger. The data inventory and its check also cover this one `auth` table. |     |
