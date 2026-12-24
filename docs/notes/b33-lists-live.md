# b33-lists-live

Requests, chats and their tab counts stay current while the app is open (05 §8, M13, M14, M42).

## CHANGELOG

### Fixed

- B33: the Requests and Chats tabs and their counts now read again on a new notification and when the app comes back.
- B33: an expired request leaves the Requests tab at its expiry, and a failed later read keeps the rows shown.
- B35: a message is no longer marked read while the app is in the background.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B33  | Cloud thread (Claude Sonnet): second check of the requests and chat screens; fixes, tests first. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                         | Status           |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B33  | Decided by Claude (technical): at a pending request's expiry the app reads the boxes again instead of hiding the row itself, so the server judges the expiry. A conversation stays joined while the app is away. | Recorded in full |
