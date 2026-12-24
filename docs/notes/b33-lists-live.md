# b33-lists-live

Requests, chats and their tab counts stay current while the app is open (05 §8, M13, M14, M42).

Merge of main, Thu 24 Dec 2026: the three migrations this branch carried (20261224150000, 151000, 152000) had landed
on main byte for byte with #865, so nothing under `supabase/` differs from main. The functions they re-create
(`private.materialise_series`, `private.job_materialise_series`, `private.job_auto_close`,
`private.job_moderation_expiry`, `public.list_ride_requests`) have no newer text on main. My ride request (#900) now
leaves Sent at its expiry too.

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
