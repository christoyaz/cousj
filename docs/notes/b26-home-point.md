# b26-home-point

The member's home point, database part (02 S0-124b). A new kind of personal data: the student decides before it
lands.

## CHANGELOG

### Added

- A member can save, read and remove a home point that only they see; it is in their data export and is deleted
  when they ask to delete their account.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B26  | Cloud thread (Claude Sonnet): the home point table, its two calls, export and deletion, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                     | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B26 | Decided by Claude: the home point is in the private schema, read only through get_my_home_point, and deleted when account deletion is asked. | this note        |
