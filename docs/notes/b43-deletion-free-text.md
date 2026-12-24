# b43-deletion-free-text

B43, from the attack test PT-PRIV-02 and the coordinator's brief of 24 Dec 2026. After a deletion the trips the member drove and the seats they booked kept their own words and typed place names (`trips.notes`, `trips.cancel_reason_text`, `trips.home_label`, `bookings.pickup_label`, and a seat's `cancel_reason_text`). `private.clear_member_free_text` is a `BEFORE DELETE` trigger on `public.profiles` (as `private.delete_member_seats` is), so `svc.delete_account` is not rebuilt and no other way of deleting a profile can forget it: a trip's notes and cancel reason become null, a typed place name becomes the one character `—` (the columns are `NOT NULL` with a non-empty check; no new column, no app change, no new string), a seat's reason becomes null when the deleted member made that cancel (the passenger's on `cancelled_by_passenger`, the driver's on `cancelled_by_driver`). The other person's words stay.

Checked for what an open report or contest still needs: a report's `evidence` is a copy made when it was filed (test: untouched), and `admin_get_report` and `admin_get_dispute` read none of these columns, so no rule like the one of 861 is needed. No server text or push builds a sentence around `home_label` or `pickup_label`; the app shows them as plain card lines, where a deleted driver's cancelled trip now shows `—`. The member's export file: their export rows go with the profile and `export-sweep` deletes the file at its next hourly run (within the hour, past its one-hour guard); not woken from the job. Decided by Claude (technical): the one-character placeholder instead of nullable columns, so no schema or reader changes.

Red output: `/mnt/project-files/lanes/B43-deletion/part-7/red-free-text.txt` (7 of 14 not ok). Mutants: a passenger-cancel rule that clears every reason fails test 6; a missing driver rule fails test 12.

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
