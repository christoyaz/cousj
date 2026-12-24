# b40-report-conversation

Staff read a report's conversation and remove a message (B40).

## CHANGELOG

### Added

- B40: moderators can read the conversation attached to a report and remove one of its messages.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B40  | Cloud thread (Claude Sonnet): conversation read and message removal; Opus critic. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                               |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| Wed 23 Dec 2026 | B40 | Decided by Claude: a removed message keeps its text in `messages` and is hidden by `messages_select`, not overwritten as 02 says, because a report's frozen evidence may not hold it. It goes with the conversation at its purge date.                 |     |
| Wed 23 Dec 2026 | B40 | Decided by Claude: removing a message needs the report taken (`in_review`, or `escalated` for an admin), and an admin when the report or the message is a staff member's, as the other decisions do. The audit row names the message as `content_ref`. |     |
