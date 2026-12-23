# b44-campuses-list

C07 part 4b (design 06 §9.7, list view): the console's `/campuses` page lists every campus, closed ones included, in the
server's order, with its code, names, open or closed, the four counts and whether its area is an outline or a fallback
circle. Read-only for every staff role until the edit form joins it. Proven by `CampusesPage.test.tsx`.

## CHANGELOG

### Added

- C07: the console's Campuses page lists every campus with its state and counts.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the list view of console page C07 (Campuses). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                           | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B44 | Decided by Claude (design; C07 part 4b): the list shows the name under the short name, and is read-only for admins too until the edit form, so no control appears before it works. | 06 §9.7          |
