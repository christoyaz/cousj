# b43-deletion-job

B43 part 6 (design 03 §3.18 and §6): the hourly job that completes the account deletions that are ready,
`private.job_complete_deletions(p_now)` (cron `complete-deletions`, `40 * * * *`). It takes the members who asked to delete,
oldest request first, at most 200 a run, and calls `svc.delete_account` for each one `private.deletion_ready` allows, each in its own
block: a failure never stops the others or undoes a member already done, and a member already gone is not a failure. One
`job_runs` row per run: the count completed, and an error that names only counts and SQLSTATEs (`deletions_failed: n (state)`;
`deletions_overdue: n` for members still there a day after the tenth day, for example a trip that will not end), so someone looks.
No Edge Function and no secret: `svc.delete_account` removes the sign-in account in its own transaction. Fictitious data only; run
on the local stack only. The M61 screen and the web delete-account page come in later parts.

The same job removes the one-way codes a deletion kept (parts 5b, 5c): a `kept` code whose end has passed and that waits for no report
is deleted; one that still waits for an open report only loses its date and goes when the report closes; a ban's code is never touched.
A failure there is named `codes_failed: <sqlstate>` in the run's row. Migration renumbered to the date 20261223 followed by 100000 (a
draft until landing). Red output: `/mnt/project-files/lanes/B43-deletion/part-5b/red-job-codes.txt`.

## CHANGELOG

### Added

- B43: an hourly job completes the ready account deletions (profile and sign-in account), with one failure never stopping the others.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the day-10 deletion job (database, part 6). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B43 | Decided by Claude (technical; part 6): the deletions are completed by an hourly SQL job, not a nightly one, so a member who is ready (nothing running or in dispute) goes within the hour and one who must wait goes within the hour after the tenth day; an overdue member is reported in `job_runs`, never silently kept. | 03 §6            |
