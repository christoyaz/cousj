# b43-departed-ban-lift

B43 part 5d (the coordinator's ask, 24 Dec 2026). A ban decided on a deleted member's report (`admin_sanction_departed`, part 5c) has no
`moderation_actions` row, so `admin_lift_sanction` could never lift it and a wrong decision stayed for good. Now:

- `private.banned_subjects.decided_report_ids` remembers the reports whose decisions made the code a ban, and `underlying_action_id` the
  action id of an ordinary ban that was on the identity when a departed ban was decided over it (the departed ban keeps its own fresh
  action id from part 5c, so the lift of an older ban cannot remove it). The lift takes back one decision only; the identity stays banned
  until the last is lifted;
- `public.admin_lift_departed_ban(p_report_id, p_reason)`: admin only, a sign-in no older than 10 minutes, a reason of 10 to 500
  characters, never a party of the report. It deletes the decision's ban code, so the person can sign up again (they have no account to
  get back); an ordinary ban that was under it comes back; a code other open reports still wait for turns back into a kept code (the delete
  trigger), and the marks are cleared. If the ordinary ban was lifted meanwhile, the identity is freed. Audit action
  `moderation.departed_lift`. No notice: the account is gone and the reporter was told when the report closed. A second call, a report
  decided with a suspension, or a report with no such ban refuses with `invalid_state` (`not_in_force`); an unknown report is `not_found`.
  The report may be purged by then: the lift still works from the id (no party check is possible), but the console cannot open a purged
  report, so it needs the id from the audit trail (accepted low);
  The answer says `still_banned`: true when another decision or the restored ordinary ban still holds the identity. It
  does not count a code that another open report still waits for: that kept code also keeps the person from signing up
  again, and the answer is then false. `admin_lift_sanction` clears `underlying_action_id` of a departed ban decided over the ban it lifts
  (before its delete): with two lifts at once the code row orders them, and a lifted ordinary ban can never be brought back (Opus review, M2).
- `admin_get_report` (re-created, the console thread asked) adds `departed: {code_waiting, ban_in_force}` to a report with no target id;
  a report about a member who is here keeps its old shape;
- `admin_lift_sanction` and `admin_apply_sanction` (both re-created whole, one statement added each) now lock the member's series first, `FOR NO KEY UPDATE` in id order, before the profile row
  (03 §1.8). Before, it took the profile row and then resumed the series, the opposite of a deletion (series, then profile), so a lift
  and a deletion could deadlock. `admin_apply_sanction` took the profile row and then the series (`suspend_effects`): with the lift's new order a
  lift and a new suspension would have deadlocked (Opus review, M1), so it takes the series first too, for a suspension or ban only. The test checks the order on the suspension path (a wrapper of `private.sanction_target` reads the
  row lock mode at that moment, for the lift and for a new suspension); the ban path shares the one lock statement placed before both branches (read, not separately observable
  in a single session);
- a suspension that was running when a ban was decided is not given back by the lift (part 5c nulls `until` on a ban), so
  the identity can sign up again before the suspension would have ended. Rated low by the security review: only an admin's
  own lift does it, and a suspension lasts at most thirty days. Keeping the end would need a new stored field.

Bans decided by part 5c between its landing and this migration carry no mark (`decided_report_ids` empty) and cannot be lifted with this call; none is expected on staging (the deploy of 861 was red), checked at deploy time.

Not a member-callable call (admin only, `admin_*`), so the PT-BOPLA-03 sweep skips it. The console control for it and for
`admin_sanction_departed` is the console thread's. Accepted lows: lifting a suspension kept after a deletion stays impossible (the
account is gone; it ends by its date); lifting an older ordinary ban while a departed decision stands writes its lift row and succeeds
while the person stays refused, as the decision says.

Rebuilt on 24 Dec on the newest text of each function it re-creates: `admin_get_report` from main's retention
of reports (20261224217000), `admin_apply_sanction` from the reason category (20261225300000, seven arguments),
`admin_lift_sanction` from the ban lift (20261220170000). Each differs from that text only by this piece's own
lines. The earlier copy had dropped the sign-out on ban and the reason category.

## CHANGELOG

### Added

- B43: an admin can lift a ban that was decided on a deleted member's report (`admin_lift_departed_ban`), with a fresh sign-in and a reason.

### Fixed

- B43: lifting or applying a sanction no longer deadlocks with an account deletion on the member's weekly trips (series locked first, as a deletion does).

## AI-USAGE

| Date            | Step | What was done                                                                                                            |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B43  | Sonnet built the lift of a departed ban and the series lock order of the lift (migration, tests, matrices); Opus review. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                        | Recorded in full                      |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Thu 24 Dec 2026 | B43 | A ban decided on a deleted member's report can be lifted by an admin (`admin_lift_departed_ban`), as the normal lift: step-up, reason, audit; a departed ban over an ordinary ban gives it back when lifted. Technical call asked for by the coordinator; no new personal data. | `docs/notes/b43-departed-ban-lift.md` |
