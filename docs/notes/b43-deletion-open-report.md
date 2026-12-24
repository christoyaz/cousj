# B43 part 5c: a report still open keeps only the one-way code

Builds on part 5b. On the day a deletion completes, a report still open about the member keeps the one-way code of their identity
(`private.banned_subjects`, the ban's keyed hash: no name, no e-mail) until the report is closed, or until the suspension it leads to
ends. A ban it leads to keeps the code as any ban's does: the design (02 §6.1.11, 08 §13.3) gives a ban's code no end, so none is added.

What is built: `banned_subjects.report_ids`; `svc.delete_account` locks the open reports and keeps the code for them (and still fails
closed when the member has no identity on file); a trigger on `public.reports` releases a closed report's id and deletes a code that
waits for nothing else; `public.admin_sanction_departed(report, action, reason)` decides a report whose member is gone (warn, 7- or
30-day suspension, ban by an admin with a fresh sign-in), because `admin_apply_sanction` needs the member's profile. Audit action
`moderation.departed`.

Review (Opus round 1) changed the design to an explicit `kind` on the code (`ban` or `kept`): a ban decided on a report becomes kind
`ban` and no second report can delete or shorten it; a ban already on file takes the open reports' ids and, if it is lifted while one is
open, becomes a kept code (trigger `private.keep_code_for_open_reports`); a staff member's open reports are escalated at the deletion
(06 R-11: the role goes with the account), so only an admin decides them; the member's profile row is locked first, so a report filed at
that moment waits and finds the member gone.

Known limits, said here and not hidden: a ban decided this way has no moderation action row (a row needs a target member), so it cannot
be lifted by `admin_lift_sanction`, and the design gives a ban's code no end either (an admin's mistake needs a migration: tell the
student); a decision on such a report cannot be corrected (a reopened report finds its code gone, or its suspension end stays); a report
reopened after the code is gone does not bring it back; the console has no control for `admin_sanction_departed` yet (owed to the console
thread); the privacy notice text is the student's and is not changed here; the expiry of codes with a date is the deletion job's (part 6, every ten minutes).

Lifting an older ordinary ban on the same identity after a departed ban was decided succeeds (its lift and audit rows are written) while the code of the departed ban stays: the person is still refused, as the decision says.
Fixed after the Opus critique of the rest branch: a ban decided on a departed member's report takes a fresh action id, so the lift of an
older ban on the same identity cannot remove it, and a suspension decided while a ban stands is refused (it would be lost with that ban).
Accepted lows from the last Opus check and the security review (no high or medium open): the jobs of one run share a transaction, so the
locks of finished members stay while the next member's are taken (03 §1.8's order holds inside a member, not across members; a deadlock
aborts that member's block only and the next run retries); the `open` to `escalated` path of a staff member's reports is tested from
`in_review` only; two narrow
deadlock windows between a deletion and a report action exist as they did before (Postgres aborts one side, the call is retried); a
report filed in the race with a deletion gets a raw foreign-key error and stores nothing; `admin_sanction_departed` checks the parties of
this report only (the target's id is gone, so the recent-trip check of `admin_apply_sanction` cannot run); the M61 screen must handle
`invalid_state` with the reason `seat_appeared`. Part 6 must delete a code past its `until` only when it waits for no report.

Added 24 Dec (coordinator's note): when the deletion escalates a staff member's open report, every admin who is no party now gets the usual
`staff.report_escalated` notice, as `admin_escalate_report` sends it (test 86, case 14; plan 53). A lift of a ban decided by
`admin_sanction_departed` is its own part (5d), as that ban could not be lifted before.

Red output: `/mnt/project-files/lanes/B43-deletion/part-5b/red-5c.txt`; the notice: `red-escalation-notice.txt`.

## CHANGELOG

### Added

- B43 part 5c: a report still open about a deleted member keeps only a one-way code until it is closed; staff can decide such a report.

## AI-USAGE

| Date            | Step | What was done                                                                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built the open-report code (trigger, `admin_sanction_departed`, tests 86); Opus critique and rounds recorded on the pull request. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full   |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Thu 24 Dec 2026 | B43 | Decided by the PC manager on the student's delegation (24 Dec 00:11Z): an open report is covered by the no-return rule: the deletion completes by day 10, and only the one-way code is kept until the report is closed, or until the sanction it leads to ends; a ban's code keeps to the design (no end). Built as `report_ids` on the code, a release trigger and `admin_sanction_departed`. | Part 5c, this note |
