# b43-purge-keeps-deletion

B43. The audit purge (PR 1198) removed a member's `account.deleted` row after 12 months even while that member still
had consent records. The consent retention step dates them by that row, so if it failed that night, the records would
have stayed for good. The purge now keeps the row until none is left. Nothing was due before late 2027.

## CHANGELOG

### Fixed

- B43: the audit purge keeps a deletion record while consent records still depend on it.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the audit purge keeps a needed deletion row. |

## decisions-log

| Date            | Step | Decision                                                                                                             | Why                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B43  | The audit purge keeps an `account.deleted` row while that member has consent records, as the row of 24 Dec requires. | The consent retention step has no other date for a deleted member. |
