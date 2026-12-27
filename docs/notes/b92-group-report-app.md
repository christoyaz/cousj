# b92-group-report-app

B92, the app part of reporting a line of a trip group (M71). The step's status is set by `b92-group-chat.md` and
unchanged here.

## CHANGELOG

### Added

- B92: another member's line in a trip's group chat can be reported, as in a one-to-one chat, behind `features.group_chat`, off.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B92  | Cloud thread (Claude Sonnet): the report of a group line in M71, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B92 | Decided by Claude: a group line's report offers "Also block" to the driver only. The group does not say who drives, and `block_user` refuses a co-passenger never met one to one, so a passenger would be offered a block that can fail; they block the driver from their one-to-one chat or the person card. | 05 M71, as built |
