# b43-deletion-history-words

B43, follow-up to the free-text piece (PR 1022) from the attack test PT-PRIV-02. The one survivor that note logged: the history of a trip's edits (`trip_changes.fields`, old and new value of each changed field) kept a deleted driver's old and new notes and place name. Design 03 says the words a member wrote always go, so `private.clear_member_free_text` (same trigger, same text as on main) gets one more step. For each history row of a trip the deleted driver drove that holds `notes` or `home_label`: `notes` becomes `[null, null]`, `home_label` becomes `["—", "—"]` unless somebody rode the trip (a completed seat), as the trip's own place name does. Every other field of the row stays.

The table is append-only, so the guard is not loosened. The step deletes the row and puts it back in the same loop, using the retention job's own exception in `private.forbid_update_delete` (a delete while `cousj.retention_job` is `on`). The setting is local to the transaction, switched on only for that loop and put back to its earlier value right after. The row comes back with its id (`overriding system value`), trip, `edit_seq`, editor, actor, shifted stops, time and all other fields, so the order and the 12-month removal do not change. The table has no insert trigger and nothing is notified from it. Only the trips of the profile being deleted are reached, and only from the profile-delete trigger.

Open reports and disagreements: nothing changes against the published notice and design 03. A report's evidence is a copy made when it was filed, and no staff screen reads `trip_changes`. Nothing here replaces a function other than `private.clear_member_free_text` (its newest text, from 20261225344000, is copied whole; its `-- replaces` line names it). Test 95 (17 checks): red `/mnt/project-files/lanes/B43-deletion/part-8/red-history.txt` (4 not ok), green `green-history.txt`, eight mutants all killed (`mutants-history.txt`): setting left on, any driver reached, notes kept, place name always cleared or always kept, new id, time lost, other fields dropped.

## CHANGELOG

### Fixed

- B43: deleting an account also clears the deleted driver's old and new notes and place names from the history of edits to their trips.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Thu 25 Dec 2026 | B43  | Sonnet wrote the history step and test 95 (test first, eight mutants killed); Opus reviews follow. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                  | Recorded in full                         |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Thu 25 Dec 2026 | B43 | A deleted driver's words in the trip-change history are cleared by deleting and re-inserting the row under the retention job's exception. | docs/notes/b43-deletion-history-words.md |
