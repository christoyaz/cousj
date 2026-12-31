# b92-group-reports

B92 part 2b: reporting a line of a trip group, database only. The step's status is set by `b92-group-chat.md` and
unchanged here.

## CHANGELOG

### Added

- B92: a line of a trip group can be reported (database), behind `features.group_chat`, off. Staff see the frozen
  snapshot and never the group.

## AI-USAGE

| Date            | Step | What was done                                                                                                |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B92  | Cloud thread (Claude Sonnet): group chat part 2b, reporting a group line and the staff's scope, pgTAP first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                      | Recorded in full    |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Sun 27 Dec 2026 | B92 | Decided by Claude: a group line is reportable if the reporter could read it when it was sent (flag on): a later block or a lost seat never stops a report (a safety act, 02 §5.3); a line sent under a standing block is `not_found`. Neighbours follow the same rule. Accepted limit: a new join overwrites `joined_at`, so the lines of an earlier stay cannot be reported. | 02 §6.5.1, as built |
| Sun 27 Dec 2026 | B92 | Decided by Claude: a trip group is never a report's attached conversation. Staff see the snapshot only, and `admin_remove_message` acts on its lines only, another member's included. 105-group-messages' "create_report refuses a group line" now asserts it for a non-member alone.                                                                                         | 02 §6.5.1, as built |
