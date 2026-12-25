# b43-deletion-push-stop

B43 part 1b (design 03 §3.18, §3.20): a member who asked to delete their account is signed out, so their phone gets no push for the ten days.
`request_account_deletion` deletes the member's push tokens and cancels their queued pushes when no trip of theirs is running (a
later request clears them once it ends), and `private.emit` (re-created once, in the staff alert block migration of the same PR, with that part's staff exception) queues no push for a scheduled member unless a trip of theirs runs
(the in-app notice is still stored); `svc.outbox_claim` cancels, instead of claiming, a due push of a scheduled member with no trip running (a push queued during their last trip, or an in-flight one, never goes out once it is over). The goodbye is a screen, never a push. The completion part deletes the tokens for good.

The two migrations are 20261225341000 (staff alerts) and 20261225341100 (push stop). Each function they re-create is the
newest definition on main with only this branch's change on it:

| Function                          | Newest earlier definition                   | Own change re-applied                                        |
| --------------------------------- | ------------------------------------------- | ------------------------------------------------------------ |
| `private.emit`                    | 20261225332100_b36_inbox_trip_ctx           | no block mute for `staff.*`; no push for a scheduled member  |
| `private.open_dispute`            | 20261217230000_b42_dispute_hold             | recipients from `private.has_role`                           |
| `private.open_late_contest`       | 20261222090000_b38c_late_contest            | recipients from `private.has_role`                           |
| `private.job_core_invariants`     | 20261218140000_b38a_live_started            | admins from `private.has_role`                               |
| `public.request_account_deletion` | 20261222410000_b43_account_deletion_request | tokens deleted and queued pushes cancelled when no trip runs |
| `svc.outbox_claim`                | 20261225335900_b13a_late_reminders          | cancel a due push of a scheduled member with no trip running |

## CHANGELOG

### Changed

- B43: a member who asked to delete their account gets no more pushes (tokens removed, queued pushes cancelled), except while a trip of theirs runs.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): stop pushes to a member with a deletion scheduled. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B43 | Decided by Claude (technical; B43 part 1b, the coordinator's ask of 23 Dec). A member with a deletion scheduled gets no push, but a driver or passenger whose trip is running keeps them until it ends (they are still told what happens on it); the in-app notice is always stored; `svc.outbox_claim` cancels a due push at claim, with the reason `deletion` when a token still exists. | 03 §3.18, §3.20  |
