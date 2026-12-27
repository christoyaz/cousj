# b43-delete-audit-last

B43 (design 03 §1.8): `svc.delete_account` wrote its audit rows (`report.escalate` for a staff member, then
`account.deleted`) before it deleted the profile, and those deletes need row locks (the profile's foreign keys set to null, the
member's reports, trips and seats). A call that holds such a row and then wants the audit chain, `block_user` on a trip that holds
the deleted member's cancelled seat or an admin call on a report the member filed, deadlocked with it, and one of the two failed
with "deadlock detected". No data is exposed. Reproduced on main with two sessions (`tools/races/b33-races.int.test.ts`, two cases,
red output in `/mnt/project-files/lanes/B43-deletion/part-10/red-deletion-audit-last.txt`, green beside it). The migration
re-creates `svc.delete_account` from its newest text (`20261225353900`) and writes every audit row after the last delete, in the
same order as before (the escalations, then `account.deleted`); the alerts to the admins are worked out where they were and sent
with their audit row. The reports that name the member (filed, about them, taken or closed) are also locked before the member's row, because a staff call on one tells the reporter, which needs that row (a second red, `red-mutant-no-report-lock.txt`). Design 03 §1.8 now names the audit chain as the last lock. Not covered, a separate change: the job that completes several members in one transaction holds the chain from the second member on. Nothing else in the function changes.

## CHANGELOG

### Fixed

- B43: completing one account deletion no longer deadlocks with a block on a shared trip or a staff call on a report the member filed; it takes the audit chain's lock last.

## AI-USAGE

| Date            | Step | What was done                                                                                            |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B43  | Cloud thread (Claude Sonnet): reproduced a deletion deadlock with two sessions and fixed its lock order. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                              | Recorded in full                                             |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Sun 27 Dec 2026 | B43 | `svc.delete_account` writes its audit rows after its last delete (03 §1.8, now naming the audit chain as the last lock), and locks the reports that name the member before the member's row, instead of listing more rows up front: every row its deletes touch is then locked first. | supabase/migrations/20261225357900_b43_delete_audit_last.sql |
