# b43-deletion-history-words

B43, follow-up to the free-text piece (PR 1022) from the attack test PT-PRIV-02. The one survivor that note logged: the history of a trip's edits (`trip_changes.fields`, old and new value of each changed field) kept a deleted driver's old and new notes and place name. Design 03 says the words a member wrote always go, so `private.clear_member_free_text` (same trigger, same text as on main) gets one more step. For each history row of a trip the deleted driver drove that holds `notes` or `home_label`: `notes` becomes `[null, null]` and `home_label` becomes `["—", "—"]`, always, also on a trip somebody rode: the trip's own place name stays there (design 02 keeps labels for statistics), but no reader needs the old and new names of an edit (Opus critique F3, decided here). Every other field of the row stays.

The table is append-only, so the guard is not loosened. The step deletes the row and puts it back in the same loop, using the retention job's own exception in `private.forbid_update_delete` (a delete while `cousj.retention_job` is `on`). The setting is local to the transaction, switched on only for that loop and put back to its earlier value right after. The row comes back with its id (`overriding system value`), trip, `edit_seq`, editor, actor, shifted stops, time and all other fields, so the order and the 12-month removal do not change. The table has no insert trigger and nothing is notified from it. Only the trips of the profile being deleted are reached, and only from the profile-delete trigger.

Not covered, said once: drivers deleted before this migration keep their words in the history (their trips' `driver_id` is already null, so the trigger cannot find them; only fictitious data exists so far). A trip report copies the trip's notes when it is filed, not the edit history, so an earlier wording of a deleted driver's notes is gone for good; no staff screen reads it.

Open reports and disagreements: nothing changes against the published notice and design 03. A report's evidence is a copy made when it was filed, and no staff screen reads `trip_changes`. Nothing here replaces a function other than `private.clear_member_free_text` (its newest text, from 20261225344000, is copied whole; its `-- replaces` line names it). Test 95 (20 checks): red `/mnt/project-files/lanes/B43-deletion/part-8/red-history.txt` (8 not ok, run on the final test against the old function text), green `green-history.txt`, eleven mutants all killed (`mutants-history.txt`): setting left on, any driver reached, notes kept, place name kept, each half of the row filter, a key added to every row, new id, time lost, other fields dropped. Design 02 DM-12 and design 03 get a line each.

## CHANGELOG

### Fixed

- B43: deleting an account also clears the deleted driver's old and new notes and place names from the history of edits to their trips.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B43  | Sonnet wrote the history step and test 95 (test first, eleven mutants killed); Opus reviews follow. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full                         |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Fri 25 Dec 2026 | B43 | The trip-change history may be changed for one purpose: at a driver's deletion the old and new notes and place names of their edits are cleared by delete and re-insert under the retention job's exception, every other field kept, the guard unchanged, and no other table gets this exception without asking (the PC manager, on the student's standing words, 25 Dec). The history's place names go on ridden trips too. | docs/notes/b43-deletion-history-words.md |
