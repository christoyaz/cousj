# b43-delete-account

B43 part 5b (design 03 §3.18, 02 §6 "Account deletion", 08 §20.11): the completion of a requested account deletion, in the
database. `svc.delete_account(uid, now)` (service only) ends what is still ahead, purges what has no foreign key, writes a
withdraw row for each consent still granted, deletes the profile (every cascade and set null of 02 runs) and audits
`account.deleted` with counts only; `private.deletion_ready` says when a member can go. The day-10 job, the Edge Function that
removes the sign-in account and the M61 screen come in the next parts. Fictitious data only; run on the local stack only.

As built: a member is ready when a deletion was requested, no trip of theirs is running and, before the tenth day, no open dispute
is left; on the tenth day an open dispute is kept without the name (its ids are set null). A trip in progress holds the member back
even after the tenth day (the trip jobs end it; the job reports it). A report's evidence snapshot is frozen by design (06 §9.3,
`private.reports_evidence_frozen`), so it keeps the member's name and id as filed until the retention job deletes the whole
report (12 months after closure); only the row's own target id is set null. The exports bucket's files go with `export-sweep`
(no other Storage bucket holds member data on main).

## CHANGELOG

### Added

- B43: `svc.delete_account` completes a requested account deletion (service only): ends what is ahead, purges counters and keys, withdraws consents, deletes the profile and audits `account.deleted`.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the completion of an account deletion (database, part 5b). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B43 | Decided by Claude (technical; part 5b): the completion never runs while a trip of the member is running, even after the tenth day; a report's frozen evidence keeps the member's name until the report's own retention ends (06 §9.3 stays as it is, the student's rule); the Edge Function of the next part is called by the job, not by the member. | 03 §3.18         |
