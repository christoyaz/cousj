# b41-staff-alert-block

B41 staff-alert gap: a staff alert reaches every admin, whatever they blocked.

## CHANGELOG

### Fixed

- B41: a staff alert (a report filed, a contest opened, a report escalated, an admin granted) now reaches a staff
  member who had blocked the member that caused it. Before, `private.emit` skipped them, so a block could silence
  the alert.

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B41  | Cloud thread (Claude Sonnet): the staff exception in `private.emit`, its pgTAP test (tests first), designs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B41 | Decided by Claude (technical; B41 staff-alert gap, the open low of PR #396, the coordinator's order of 23 Dec). `private.emit` applies its "never to a member who blocked the actor" rule to every event except `staff.*`, which a staff member cannot mute (06 §12); the actor still never gets an alert about their own action. Design 03 §1.7 and 06 §12 carry the amendment. The b36 body is otherwise unchanged; same signature, so the owner-only grants stay. | 03 §1.7, 06 §12  |
