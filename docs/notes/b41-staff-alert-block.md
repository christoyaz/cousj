# b41-staff-alert-block

B41 staff-alert gap: a staff alert reaches every admin, whatever they blocked.

## CHANGELOG

### Fixed

- B41: a staff alert (a contest opened, an admin granted; report alerts already got through) now reaches a staff
  member who had blocked the member that caused it. Before, `private.emit` skipped them, so a block could silence
  the alert.
- B41: the two contest alerts (a no-show contest, a late-arrival contest) now go only to staff in good standing, the
  way every staff check decides. Before, a suspended or banned staff member, or one whose deletion was scheduled,
  still got `staff.contest_new` because the recipients came from the role rows alone.
- B41: the core-invariants alert (`staff.core_invariants_red`) now goes only to admins in good standing too. Before, an admin
  whose account deletion was scheduled while a trip of theirs ran (a driver mid-trip can finish) was still told.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                    |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B41  | Cloud thread (Claude Sonnet): the staff exception in `private.emit`, the contest-alert and core-alert recipient fixes, their pgTAP tests (tests first), designs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B41 | Decided by Claude (technical; B41 staff-alert gap, the open low of PR #396, the coordinator's order of 23 Dec). `private.emit` applies its "never to a member who blocked the actor" rule to every event except `staff.*`, which a staff member cannot mute (06 §12); the actor still never gets an alert about their own action. Design 03 §1.7 and 06 §12 carry the amendment. The newest body (20261225332100) is otherwise unchanged; same signature, so the owner-only grants stay. The two contest alerts (`private.open_dispute`, `private.open_late_contest`) pick recipients with `private.has_role(user, 'moderator')` instead of the role rows alone, so a suspended, banned or deletion-scheduled staff member gets nothing; the parties stay excluded (pgTAP file 83). `private.job_core_invariants` picks its admins with `private.has_role(user, 'admin')` instead of `is_active_member`, which still says yes for a scheduled deletion while a trip runs (pgTAP file 84). | 03 §1.7, 06 §12  |
