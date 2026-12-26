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

| Date            | Id  | Decision                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B93 | Decided by Claude: Settings shows the "Notification types" row while `features.notification_preferences` reads on (05 §4.5); a lost read keeps what is shown and is tried twice more. M65 sends only the switch pressed. |                  |
