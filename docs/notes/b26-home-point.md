# b26-home-point

The member's home point, database part (02 S0-124b). A new kind of personal data, in the design (02 S0-124b);
go-ahead by the PC manager, 23 Dec. The student has not answered yet, and this does not land before they do: one
private row per member, seen only by that member, used only to pre-fill points, removable, never sent to staff or
other members.

Corrected Thu 24 Dec 2026: this note and the pull request first said the student had approved the home point. That
yes was the PC manager's.

## CHANGELOG

### Added

- A member can save a home point that only they see, change or remove it in Edit profile, and finds it filled
  in as their pickup or start; it is in their data export and is deleted when they ask to delete their account.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B26  | Cloud thread (Claude Sonnet): the home point table, its two calls, export and deletion, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                   | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B26 | Decided by Claude: the home point is in the private schema, read only through get_my_home_point, and deleted when account deletion is asked.                               | this note        |
| Wed 23 Dec 2026 | B26 | Decided by Claude: a filled-in home point is named by its area, never "Home", since the name goes to the server and to other members; it opens before the last used point. | this note        |
