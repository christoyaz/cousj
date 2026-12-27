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

| Date            | Id  | Decision                                                                                                                                                                                                                                                                              | Recorded in full    |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Sun 27 Dec 2026 | B92 | Decided by Claude: a group line is reportable by the group reads' own rule, flag included; every other line is `not_found`. The snapshot's neighbours are the lines the reporter reads, so none from before their join, across a block or removed.                                    | 02 §6.5.1, as built |
| Sun 27 Dec 2026 | B92 | Decided by Claude: a trip group is never a report's attached conversation. Staff see the snapshot only, and `admin_remove_message` acts on its lines only, another member's included. 105-group-messages' "create_report refuses a group line" now asserts it for a non-member alone. | 02 §6.5.1, as built |
