# b43-departed-ban-lift

B43 part 5d (the coordinator's ask, 24 Dec 2026). A ban decided on a deleted member's report (`admin_sanction_departed`, part 5c) has no
`moderation_actions` row, so `admin_lift_sanction` could never lift it and a wrong decision stayed for good. Now:

- `private.banned_subjects.decided_report_ids` remembers the reports whose decisions made a kept code a ban (set only on a code that was a
  kept one, or a departed ban a second report bans again: an ordinary ban on file is never marked, so this call cannot lift it). The lift
  takes back one decision only; the identity stays banned until the last is lifted. A suspension's end already on the code now stays
  in `until` when a ban is decided (changed from part 5c, which nulled it; test 86 case 13d follows): lifting the ban then gives back a
  kept code that ends with the suspension. The report may be purged by then: the lift still works from the id (no party check is
  possible), but the console cannot open a purged report, so it would need the id from the audit trail (accepted low);
- `public.admin_lift_departed_ban(p_report_id, p_reason)`: admin only, a sign-in no older than 10 minutes, a reason of 10 to 500
  characters, never a party of the report; it deletes the ban's code, so the person can sign in again (they have no account to get back:
  they sign up fresh). A code other open reports still wait for turns back into a kept code (the delete trigger), and the mark is cleared.
  Audit action `moderation.departed_lift` (entity `report`). No notice is sent: the account is gone and the reporter was told when the
  report closed. A second call, a report decided with a suspension, or a report with no such ban refuses with `invalid_state`
  (`not_in_force`); an unknown report is `not_found`;
- `admin_get_report` (replaced whole; the console thread asked) adds `departed: {code_waiting, ban_in_force}` to a report that has no
  target id (the member's account is gone); a report about a member who is here keeps its old shape (test 52 is unchanged). The console
  offers the decision when `code_waiting` and the lift when `ban_in_force`. Landing note: this replaces `admin_get_report` whole, so
  rebuild it from main's newest text if another change touched it;
- `admin_sanction_departed` is replaced whole to set the mark; the trigger function `private.keep_code_for_open_reports` is replaced to clear it.

Not a member-callable call (admin only, `admin_*`), so the PT-BOPLA-03 sweep skips it. The console control for it and for
`admin_sanction_departed` is the console thread's. Equivalent mutant noted: the `kind = 'ban'` filter in the lift is a second guard, as
the mark is only ever set on a ban and cleared when the code turns kept. Red output:
`/mnt/project-files/lanes/B43-deletion/part-5b/red-lift.txt` and `red-lift-read.txt`. Migration number is a draft until landing (ledger).

## CHANGELOG

### Added

- B43: an admin can lift a ban that was decided on a deleted member's report (`admin_lift_departed_ban`), with a fresh sign-in and a reason.

## AI-USAGE

| Date            | Step | What was done                                                                                                         |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built the lift of a departed ban (migration, test 88, matrices); Opus critique and rounds on the pull request. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                         | Recorded in full                      |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Thu 24 Dec 2026 | B43 | A ban decided on a deleted member's report can be lifted by an admin (`admin_lift_departed_ban`), as the normal lift: step-up, reason, audit. Technical call asked for by the coordinator; no new personal data. | `docs/notes/b43-departed-ban-lift.md` |
