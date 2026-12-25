# b44-calendar-page

The console's Calendar page (C08).

## CHANGELOG

### Added

- B44: the console's Calendar page: holidays and closures by month, with a campus filter; an admin adds, edits and
  deletes dates after seeing how many trips and booked passengers the day has. The Audit log names calendar entries.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the Calendar page and its typed calls, component tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                          |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B44 | Decided by Claude (technical, easy to undo; C08). The page shows the academic year from 1 September and later. The "cancel booked trips" box is ticked only for a new closure, never for an edit. |     |
