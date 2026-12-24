# b26-home-point

The member's home point (02 S0-124b). A new kind of personal data, in the design: one private row per member,
seen only by that member, used only to pre-fill points, removable, never sent to staff or other members.

Corrected Thu 24 Dec 2026: this note and the pull request first said the student had approved the home point,
when that yes was the PC manager's. The student themselves approved it on Thu 24 Dec 2026 (row below). The
privacy notice and the "what we keep" line are in the settings pages' notice pull request, with the approved text.

## CHANGELOG

### Added

- A member can save a home point that only they see, change or remove it in Edit profile, and finds it filled
  in as their pickup or start; it is in their data export and is deleted when they ask to delete their account.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B26  | Cloud thread (Claude Sonnet): the home point table, its two calls, export and deletion, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B26 | Decided by Claude: the home point is in the private schema, read only through get_my_home_point, and deleted when account deletion is asked.                                                                                                                                                                                                                                                                                     | this note        |
| Wed 23 Dec 2026 | B26 | Decided by Claude: a filled-in home point is named by its area, never "Home", since the name goes to the server and to other members; it opens before the last used point.                                                                                                                                                                                                                                                       | this note        |
| Thu 24 Dec 2026 | B26 | Decided by the student (question card, 08:10Z): the home point, yes, with this notice text: "If you save a home point, only you see it; it fills in your pickup or start, and we keep it until you remove it or ask to delete your account. A point you use on a trip or request is seen by others, like any point." In the list of kept data: "Home point, if you save one: until you remove it or ask to delete your account". | 02 S0-124b       |
| Thu 24 Dec 2026 | B26 | Decided by Claude, to hold the approved sentence: the point fills a ride towards campus only (05 M44, pickup and departure points), and removing or replacing it, or asking to delete the account, also drops the member's unpublished quotes, which kept a copy.                                                                                                                                                                | 05 M44           |
