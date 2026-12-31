# B59 — a moderator removes a profile photo, server side (X1, flag off)

## CHANGELOG

### Added

- A moderator can remove a member's profile photo, with a reason; the member is told (B59, server side).

## AI-USAGE

| Date            | Step | What                                                                                |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B59  | Cloud thread (Claude Sonnet): admin_remove_content for a profile photo, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                 | Recorded in full      |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Sun 27 Dec 2026 | B59 | Decided by Claude: `admin_remove_content` takes `profile_photo` only, since messages already have their own call; it works whatever the account's state and with the extra switched off. | 06 §9.3, as-built row |
