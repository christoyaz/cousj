# b43-deletion-request

B43 part 5a (design 03 §3.18, §4.10; 08 §20.11): the request to delete an account. The completion (`svc.delete_account`,
the day-10 job, the Edge Function and the screens) comes in the next parts.

As built: the member's own seat ends with `member_choice` and the driver's trip with the neutral `other` (a trip's reason is readable by its passengers). A trip in progress, or boarding with someone on board, is kept, and so is every trip-day call until it is over (`private.running_trips`), though a trigger on trips, series, bookings, requests and pins refuses every new row for a scheduled member; once nothing runs, a scheduled account is refused like a suspended one. A scheduled account has no staff powers (`has_role`), and the last admin who can act cannot schedule (`last_admin`; `admin_revoke_role` counts the same way). Deletion vs accept (T-DEL-4) is not tested yet: it comes with the completion part. No series booking exists yet (B37); its standing seats end with that part. Known limits: the sign-out deletes `auth.sessions`, so an access token already issued lives until it expires (the guards still refuse anything new once nothing runs); `publish_trip` and pin creation check the member before taking the member lock (the same older pattern as a suspension), and the member lock is taken before each trip's passengers' locks (as `suspend_effects` does; a retryable 40P01 is the worst case).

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
