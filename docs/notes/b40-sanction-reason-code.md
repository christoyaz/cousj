# b40-sanction-reason-code

The reason category of a suspension or a ban, database part (B40, S0-82).

## CHANGELOG

### Added

- B40: a suspension or a ban can carry a reason category from a fixed list; the member's account state returns it.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B40  | Claude wrote the reason category column, its tests, matrices and design 02, 03 and 05 rows. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                    | Source                  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Wed 23 Dec 2026 | B40  | Decided by the PC manager under S0-82 (the student chose the suspended page with a reason category; only the list was open): `moderation_actions.reason_code` is one of unsafe_driving, harassment, false_information, repeated_no_shows, other (shown as: broke the community rules), picked by the moderator for a suspend or a ban, never copied or pre-filled from a report; shown to that member and staff only; older rows have none. | PC manager, 23 Dec 2026 |
