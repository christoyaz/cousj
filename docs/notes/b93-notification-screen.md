# b93-notification-screen

B93, app part (X7): M65, the five notification switches, reached from Settings only while the server offers them.

## CHANGELOG

### Added

- B93: a Notifications page with a switch per type of push (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B93  | Cloud thread (Claude Sonnet): the M65 schema, client, screen and route. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B93 | Decided by Claude: the app has no flag reader, so Settings shows the "Notification types" row only when `get_notification_preferences` answers (the server refuses while the flag is off). |                  |
