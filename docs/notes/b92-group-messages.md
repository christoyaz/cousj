# b92-group-messages

B92 part 2: sending, listing and reading in a trip group, database only. The step's status is set by
`b92-group-chat.md` (in progress) and unchanged here.

## CHANGELOG

### Added

- B92: sending, listing and reading in the trip group chat (database), behind `features.group_chat`, off.
- B92: group line and join times are read under the group's lock, and the data export keeps a group notice's `group_id`.

## AI-USAGE

| Date            | Step | What was done                                                                                                      |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B92  | Cloud thread (Claude Sonnet): group chat part 2, the four group RPCs, block and join filters, pushes, pgTAP first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                   | Recorded in full    |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Sun 27 Dec 2026 | B92 | Decided by Claude: the group has its own RPCs (`send_message_to_group`, `list_group_conversations`, `list_group_messages`, `mark_group_read`); the 1:1 RPCs are not re-created. The send's name falls under the edge's `send_message*` matchers.                           | 03 §3.15, as built  |
| Sun 27 Dec 2026 | B92 | Decided by Claude: a cancelled trip makes its group read-only at once (no 2 h, unlike 1:1: the riders have left with their seats). A group row gets no `last_message_at`, which members could read across a block.                                                         | 03 §3.15, as built  |
| Sun 27 Dec 2026 | B92 | Decided by Claude: a group's `message.new` carries `{group_id}`, so the push names no trip and no side ("You have a new message"). `message.created` on the topic key holds the line's id only; a blocked member's app gets that id and reads nothing (accepted residual). | 02 §6.5.1, as built |
| Sun 27 Dec 2026 | B92 | Decided by Claude: on a roster loss each remaining member gets `roster_changed` `{conversation_id}` on their own `user:` topic. An open contest of any booking on a trip holds its group from the purge.                                                                   | 02 §6.5.1, as built |
