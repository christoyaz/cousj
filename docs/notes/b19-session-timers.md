# b19-session-timers

The console's idle and absolute session timers (B19 part 5).

## CHANGELOG

### Added

- B19 part 5: the console's session timers. After 13 minutes without a key or a click a dialog says "You will be
  signed out in 2 minutes" with a "Stay signed in" button; at 15 minutes the tab signs out locally and goes to
  `/login?reason=idle`. Eight hours after the staff session started it signs out whatever the activity, with
  `reason=expired`. Not mounted yet: the route guard part puts it inside the signed-in area.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B19  | Cloud thread (Claude Sonnet): the session timers component and its tests (tests first). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B19 | Decided by Claude (technical; B19 part 5). One tick a second compares `Date.now()` with the last pointerdown or keydown and with the session start, instead of one timer per limit, so a computer that slept past a limit signs out at its next tick. While the dialog is open only its button counts as activity. A start time that cannot be read counts as expired. The client clock is trusted for the 8 hours; the server's own `reauth_required` check (SSO older than 8 h) is the enforcement. The idle and absolute time-outs sign out locally only, as 06 §4.4 says. | 06 §4.4          |
