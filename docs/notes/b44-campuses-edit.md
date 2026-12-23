# b44-campuses-edit

C07 part 4c, first half (design 06 §9.7): `/campuses/:id` edits one campus and `/campuses/new` creates one. A save
sends only the changed keys with the `updated_at` read and a reason; a move of more than 500 m needs `MOVE`; "Use a
circle" saves a null outline; a GeoJSON file can be uploaded; closing and opening are their own actions; a moderator
reads only. A second tab lists, adds, edits, closes and opens the campus's gates. The map preview is not built yet. Proven by `CampusDetailPage.test.tsx` and
`draft.test.ts`.

## CHANGELOG

### Added

- C07: admins can create, edit, open and close campuses in the console.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the campus edit form of page C07. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B44 | Decided by Claude (design; C07 part 4c): opening and closing are separate buttons with their own reason, not a form field, and a new campus is created at `/campuses/new`, so each audit row says one thing.                                                                                                                                                                                                                        | 06 §9.7          |
| Wed 23 Dec 2026 | B44 | Decided by Claude (process; C07 part 4c): three extra targeted checks after the allowed ones, because each found a fault left by the last fix; the last change replaced native `disabled` with `aria-disabled` on the page's actions. Two lows stay open: an untouched new-campus form says "Fix the marked fields first." with none marked, and ReasonDialog's own Confirm drops focus while a save runs (older than this change). | 06 §9.7          |
