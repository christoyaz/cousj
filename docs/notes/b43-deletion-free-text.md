# b43-deletion-free-text

B43, from the attack test PT-PRIV-02 and the coordinator's brief of 24 Dec 2026. After a deletion the trips the member drove and the seats they booked kept their own words and typed place names (`trips.notes`, `trips.cancel_reason_text`, `trips.home_label`, `bookings.pickup_label`, and a seat's `cancel_reason_text`). `private.clear_member_free_text` is a `BEFORE DELETE` trigger on `public.profiles` (as `private.delete_member_seats` is), so `svc.delete_account` is not rebuilt and no other way of deleting a profile can forget it: a trip's notes and cancel reason become null, a typed place name becomes the one character `—`, except on a trip somebody rode and on a seat that completed, which keep their place names as design 02 keeps labels for statistics (labels and distances are kept for statistics, 02 §6.3) (the coordinator's refinement, 24 Dec 2026, after an attack test found a cancelled trip keeping its name) (the columns are `NOT NULL` with a non-empty check; no new column, no app change, no new string), a seat's reason becomes null when the deleted member made that cancel (the passenger's on `cancelled_by_passenger`, the driver's on `cancelled_by_driver`). The other person's words stay.

Checked for what an open report or contest still needs: a report's `evidence` is a copy made when it was filed (test: untouched), and `admin_get_report` and `admin_get_dispute` read none of these columns, so no rule like the one of 861 is needed. No server text or push builds a sentence around `home_label` or `pickup_label`; the app shows them as plain card lines, where a deleted driver's cancelled trip now shows `—`. The member's export file: their export rows go with the profile and `export-sweep` deletes the file at its next hourly run (within the hour, past its one-hour guard); not woken from the job. Decided by Claude (technical): the one-character placeholder instead of nullable columns, so no schema or reader changes.

The stops the member owns (`trip_stops.label` is a copy of the typed place name, and a passenger who rode reads it in `get_trip`) are cleared first; design 03's line "Their trips' labels stay" is amended, and the data inventory's `on_account_deletion` of the six columns says so. Known survivor, logged and not fixed here: `trip_changes.fields` (append-only history) keeps old and new notes and place name; no member can read it after the deletion (`get_last_trip_change` needs a live seat or the driver). It stays until the history job (08 §20.7) deletes it 12 months after the trip, and while a report or dispute holds the trip. Clearing it is not simple: the shared guard `private.forbid_update_delete` lets only the history job delete, so an update needs a new exception in a guard that many tables share (a change to what a check checks), and deleting the rows would change what `get_last_trip_change` shows a rider and what the export holds. The privacy notice should name this one case (kept in a history table no member can read, up to 12 months after the trip). The invite note a driver sent is cleared by the trigger (test 91, mutant killed). Lock order as 03 §1.8: trips, ride requests, seats, then stops; a deadlock would roll the deletion back and the hourly job retries it.

Red output: `/mnt/project-files/lanes/B43-deletion/part-7/red-free-text.txt` (7 of 14 not ok, before the stop labels were added; the invite note: `red-free-text-invite.txt`). Mutants: a passenger-cancel rule that clears every reason fails test 6; a driver rule without the `cancelled_by_driver` condition fails test 12; no stop-label update fails test 13; the three "somebody rode" rules each fail a test (`part-7/mutants-free-text-took-part.txt`).

## CHANGELOG

### Fixed

- B43: deleting an account now also clears its own free words and typed place names from the trips and seats that stay.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B43  | Sonnet wrote the trigger and test 91 (test first, two mutants killed); Opus critique and review. |

## decisions-log

| Date            | Id  | Decision                                                                                                                               | Recorded in full                     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Thu 24 Dec 2026 | B43 | A deleted member's typed place names become one neutral character and their own words become null, in a trigger on the profile delete. | docs/notes/b43-deletion-free-text.md |
