# b43-delete-account

B43 part 5b (design 03 §3.18, 02 §6 "Account deletion", 08 §20.11): the completion of a requested account deletion, in the
database. `svc.delete_account(uid, now)` (service only) ends what is still ahead, purges what has no foreign key, writes a
withdraw row for each consent still granted, deletes the profile (every cascade and set null of 02 runs) and audits
`account.deleted` with counts only; `private.deletion_ready` says when a member can go. It also deletes the sign-in account
(`auth.users`, with its sessions and identities) in the same transaction, so no token can sign the member in again and make a
fresh empty profile under the same id (a gap an Edge Function calling `auth.admin.deleteUser` after the commit would leave);
the day-10 job and the M61 screen come in the next parts. Fictitious data only; run on the local stack only.

As built: a member is ready when a deletion was requested, no trip of theirs is running and, before the tenth day, no open dispute
is left; on the tenth day an open dispute is kept without the name (its ids are set null). A trip in progress holds the member back
even after the tenth day (the trip jobs end it; the job reports it). A report's evidence snapshot is frozen by design (06 §9.3,
`private.reports_evidence_frozen`), so it keeps the member's name and id as filed until the retention job deletes the whole
report (12 months after closure); only the row's own target id is set null. Reviews found states the foreign keys' SET NULL could not cross: a trip that has arrived (`trips_driver_chk`, widened by `arrived`), a contest's RESTRICT key to the member's mark (set null first) and seats still active on an arrived trip (ended with the member). Two cases wait instead: a seat under a contest (`seat_in_contest`; `bookings_passenger_chk` and its test in 31-bookings stay as they are, 02 §6.4.5) and a mark still open to contest involving the member, as the seat's passenger or as the driver of an arrived or interrupted trip (`mark_pending`, the contest window only); a later contest or counter-claim needs the other side's id. A running suspension holds the completion back until the tenth day (`suspended`), an open report against the member too (`open_report`, it then stays for staff with no target id); a suspension that outlasts the tenth day leaves a one-way code of the identity (the ban's keyed hash, `private.banned_subjects` with a new `until`) until it ends, so the member cannot come back as a fresh, active account meanwhile (the student, 24 Dec 2026; the hourly deletion job removes the row once the date has passed). The driver's full name is removed from the reminders the job wrote to passengers. The completion locks the series and every trip of theirs that is not over before the member's own rows (03 §1.8). It does not set `account_status = 'deleting'`: the completion is one transaction. Tests 83 and 84 cover each (red output in the lane folder). The exports bucket's files go with `export-sweep`
(no other Storage bucket holds member data on main).

Lock order, found by the ban-sessions review: `private.deletion_effects` is replaced again (its trip set is read before the locks and
checked again after the user locks; a seat or trip that appeared meanwhile stops the call with `invalid_state` (reason `seat_appeared`), rolled back whole,
for the job or the app to try again), with a race test `tools/races/b43-deletion-race.int.test.ts` (an accept holds the member's lock and
commits a seat on a trip the deletion did not lock, while the driver's cancel holds that trip and wants the member's lock). The deadlock
itself depends on which waiter wakes first, so the test asserts the property: no seat is ended on an unlocked trip, and nobody is a
deadlock victim.

Series and coverage: `svc.delete_account` deletes the member's weekly series before the profile (found by the ban-sessions review; red:
a trip linked to a series made the cascade fail on `trips_series_id_fkey`), tested in 83. `87-deletion-coverage` pins every foreign key
to a member and every member column without one, and fails when a table joins them unlisted: the extras (notification preferences,
vehicles and photos, ratings) each add their own line and a case in 83.

Round 2 (Opus, 24 Dec): the sign-in service's own log (`auth.audit_log_entries`, which holds the e-mail address and the network
address and has no foreign key) was left behind, so the ids kept elsewhere could be turned back into an address; the deletion now
removes the member's entries (by actor id, by `traits.user_id`, and by e-mail alone) in the same transaction (test 83 plants all three
kinds and an entry of nobody here; red first, saved in `red-5b-round2.txt`). The per-conversation message counter (`<conversation>:<member>`) goes too, and a
withdraw row is now asserted to come from the system with the granted text version. Design 08 §20.11 and 03 §3.18 say what is built (no Edge Function, no
`deleting` status). Known and left: test 83 and 84 are single-session, so the outer lock block of `svc.delete_account` and its
re-read under the member's lock have no two-session test (the race test covers `private.deletion_effects`); `banned_subjects.action_id`
is not asserted; `staff.admin_granted` notifications of other admins keep the id (an id only, no name) of an admin who later deletes;
`banned_subjects.until` rows are removed by the day-10 job of part 6, which must ship with this part's first caller.

Attack read (24 Dec, local stack): a block hid the pair's thread from the blocked member only while the block row named the blocker.
When the blocker was deleted the row cascaded, the thread's other id became null and a null counted as "not blocked", so the blocked
member saw the thread again. `private.conversation_member` (text of 20261219130001) now keeps a thread that a block closed
(`closed_reason = 'blocked'`) hidden when the other member is gone (test 88, red first, saved in `red-block-hidden.txt`). The seat the block ended (`cancelled_by_system`, no reason) in My trips came back the same way (driver null); `public.list_my_trips` (text of 20261223460000, B29, so this part must land after it) hides it, red in `red-block-seat.txt`. The
price: a thread left read-only after an unblock also disappears from the remaining member when the other deletes. A minimum wait before completion is decided separately and built in the day-10 job.

Security review (24 Dec, identification on head 12c79907): two mediums with one cause, the block row cascading away with the profile and
the other id on kept rows becoming null (read as "no block"): a blocked passenger read the deleted driver's home pin of a finished trip,
and a blocked driver read a deleted requester's pickup, label and note. Test 89 (red first, `red-block-locations.txt`) now passes:
the completion nulls the pin, the route line (which starts or ends at the pin; a second pass by Opus found it, `red-block-route.txt`) and the owned stops' points of the member's trips (`trips_home_pin_chk` allows an arrived trip too, as
`trips_driver_chk` does) and deletes their ride requests. Decided by Claude (technical; stricter than 02 for a deleted member's own exact
locations; the labels, a place or locality, stay). Accepted lows: threads and seats that a block hid before they were closed or finished
by another cause (their reason is not `blocked`) come back for the blocked member after the blocker goes, with the blocker's name, id,
messages and exact locations gone; a request a block cancelled is deleted with its requester; a seat that moderation cancelled with a
trip that was not cancelled for moderation stays hidden once the driver is deleted; the lift of a suspension after the account is gone
(admin_lift_sanction needs a profile) belongs to the ban-lift part, before the first caller.

## CHANGELOG

### Added

- B43: `svc.delete_account` completes a requested account deletion (service only): ends what is ahead, purges counters and keys, withdraws consents, deletes the profile and audits `account.deleted`.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the completion of an account deletion (database, part 5b). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full                                       |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Wed 23 Dec 2026 | B43 | Decided by Claude (technical; part 5b): the completion never runs while a trip of the member is running, even after the tenth day; a report's frozen evidence keeps the member's name until the report's own retention ends (06 §9.3 stays as it is, the student's rule); the sign-in account is deleted by SQL in the same transaction, not by an Edge Function after it, and the member no longer calls anything: the day-10 job does; a member whose seat is under a contest, or who is party to a mark still open to contest, waits for it (the student chose this on Wed 23 Dec 2026, on a card: it departs from "at day 10 it completes anyway" for those two cases). | 03 §3.18                                               |
| Thu 24 Dec 2026 | B43 | Decided by the student (question 26, 24 Dec): a suspended member who deletes waits for the suspension, at most to day 10; a suspension that outlasts day 10 leaves a one-way code of the identity (the ban's keyed hash, `private.banned_subjects.until`) until it ends, and the privacy notice says so; waiting with no limit is not built. Accepted lows, bounded and failing closed: a suspension code cannot be lifted by staff once the account is gone (`admin_lift_sanction` needs the profile; it ends by itself at its date), and lifting a ban after a deletion removes the one row of a suspension that still stood (needs an admin's lift).                     | Part 5b, `private.deletion_held`, `svc.delete_account` |
