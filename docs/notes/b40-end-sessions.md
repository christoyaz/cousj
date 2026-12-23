# b40-end-sessions

A suspension or a ban signs the member out (B40).

## CHANGELOG

### Security

- B40: a suspension or a ban ends the member's sessions at once.

### Fixed

- B40: a suspension no longer deadlocks with a driver cancelling a trip over the same passengers.
- B40: a suspension no longer deadlocks with a driver cancelling a weekly trip.

## AI-USAGE

| Date            | Step | What was done                                                                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B40  | Cloud thread (Claude Sonnet): a suspension or a ban ends the member's sessions, pgTAP; user locks taken in ascending id, race test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B40 | Decided by Claude (security; 08 §5.8). A suspension or a ban deletes the member's `auth.sessions` rows inside `admin_apply_sanction`, through `private.end_user_sessions`, instead of the event and Edge Function sketched in 03: one transaction, nothing to retry. An access token already issued lasts up to an hour, and RPCs refuse by account status. | 03 §3.17         |
