# b43-deletion-job

B43 part 6 (design 03 §3.18 and §6): the job (every ten minutes) that completes the account deletions that are ready,
`private.job_complete_deletions(p_now)` (cron `complete-deletions`, `*/10 * * * *`). It takes the members who asked to delete,
oldest request first, at most 200 a run, and calls `svc.delete_account` for each one `private.deletion_ready` allows, each in its own
block: a failure never stops the others or undoes a member already done, and a member already gone is not a failure. One
`job_runs` row per run: the count completed, and an error that names only counts and SQLSTATEs (`deletions_failed: n (state)`;
`deletions_overdue: n` for members still there a day after the tenth day, for example a trip that will not end), so someone looks.
Accepted low (attack read of 57ff27eb): the ready filter (`deletion_ready` in the list's WHERE) runs outside the per-member block, so if it ever raised for one member the whole run would stop; no real data makes it raise (it only reads), and the next run is the same, so the run row would show the error. No Edge Function and no secret: `svc.delete_account` removes the sign-in account in its own transaction. Fictitious data only; run
on the local stack only. The M61 screen and the web delete-account page come in later parts.

The same job removes the one-way codes a deletion kept (parts 5b, 5c): a `kept` code whose end has passed and that waits for no report
is deleted; one that still waits for an open report only loses its date and goes when the report closes; a ban's code is never touched.
A failure there is named `codes_failed: <sqlstate>` in the run's row. Migration numbered with the date 20261223 followed by 500000 (a
draft until landing). Red output: `/mnt/project-files/lanes/B43-deletion/part-5b/red-job-codes.txt`.

Waiting time (24 Dec; an attack read asked for three changes, made here): the seventh-day floor is also inside `svc.delete_account` (`too_early`, so no caller can skip it), the job takes only members `deletion_ready` allows (members held back no longer fill the 200 of a run), and it runs every ten minutes so a deletion is at most ten minutes past its tenth day. Waiting time: a request never completes before the seventh day and always completes by the tenth. `private.deletion_earliest_at`
(request plus 168 hours) is the one named value; the job takes only members past it, and `private.deletion_due_at` stays the latest.
The member is signed out at once and nothing new can start, as since the request; the scheduled page names the date. Test 85 covers
both ends (nothing an hour before the seventh day, completed on it, completed by the tenth), red first in `red-min-wait.txt`.

## CHANGELOG

### Added

- B43: a job (every ten minutes) completes the ready account deletions (profile and sign-in account), with one failure never stopping the others, never before the seventh day after the request and always by the tenth.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the day-10 deletion job (database, part 6). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B43 | Decided by Claude (technical; part 6): the deletions are completed by a SQL job every ten minutes, not a nightly one, so a member who is ready (nothing running or in dispute) goes within ten minutes of the seventh day, and one who must wait goes within ten minutes of the tenth day; an overdue member is reported in `job_runs`, never silently kept.                                                                                                 | 03 §6            |
| Thu 24 Dec 2026 | B43 | Decided by the PC manager on the student's delegation of 24 Dec (the student has not read it yet): a requested deletion never completes before the seventh day and always completes by the tenth; the member is signed out at once, nothing new can start, and the scheduled page names the date; the published privacy notice keeps its meaning (within 10 days of the request). The earliest moment is the one named value `private.deletion_earliest_at`. | 03 §3.18         |
