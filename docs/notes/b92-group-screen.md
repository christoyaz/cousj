# b92-group-screen

B92 part 3: the trip group chat in the app (M71). The step's status is set by `b92-group-chat.md` and unchanged
here. Riders already in a group see a join only on the next message, notification, rejoin or return, because the server announces no join.

## CHANGELOG

### Added

- B92: the trip group chat in the app (its row in Chats, its screen, its notification tap), behind
  `features.group_chat`, off.

## AI-USAGE

| Date            | Step | What was done                                                                                                |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B92  | Cloud thread (Claude Sonnet): group chat part 3, client and screen (M71) on the 1:1 components, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B92 | Decided by Claude: the group has no ⋯ menu and no report of a line yet, since `create_report` takes no group; a member is reported from their person card on the trip. The header opens the trip. Reporting a group line is still to build.        | 05 M71, as built |
| Sun 27 Dec 2026 | B92 | Decided by Claude: another member's quick reply reads in the passenger's words (the read model names no sender's side), and the Chats row writes the sender's full name before their line. Unsent group messages wait and go again as 1:1 ones do. | 05 M71, as built |
