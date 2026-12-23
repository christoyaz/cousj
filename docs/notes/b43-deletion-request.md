# b43-deletion-request

B43 part 5a (design 03 §3.18, §4.10; 08 §20.11): the request to delete an account. The completion (`svc.delete_account`,
the day-10 job, the Edge Function and the screens) comes in the next parts.

As built: Design 03 §3.18 now records the student's decision of 23 Dec 2026 and the as-built answers; T-DEL-1 reads "none refuses it". The member's own seat ends with `member_choice` and the driver's trip with `account_deleted`, so another party never reads a reason about the account. No series booking exists yet (B37); its standing seats end with that part. Known limit: the sign-out deletes `auth.sessions`; an access token already issued lives until it expires (the guards above still refuse anything new).

## CHANGELOG

### Added

- B43: `request_account_deletion()` ends a member's upcoming seats, trips, requests, pins and series at once, keeps a trip in progress, signs the member out and schedules the deletion ten days later; `get_deletion_blockers()` lists a trip in progress and an open dispute; `get_my_account_state` also carries `deletion_due_at`.

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the deletion request, its blockers and the scheduled-state rules. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B43 | Decided by Claude (technical; part 5a): the scheduled deletion is `profile_private.deletion_requested_at is not null` (no new status or column), the completion date is computed (request plus ten days), and a scheduled account is refused by `assert_active_member` (reason `deletion_scheduled`) and `is_active_member` while finishing calls stay open. | 03 §3.18         |
