# b46-console-sidebar

The console's sidebar lists every page that has landed, with the two queue counts (design 06 §8.1).

## CHANGELOG

### Added

- B46: console sidebar links to Overview, Reports, Contests, Members, Sanctions, Campuses, Staff and roles, Rules and App settings, with the number waiting on Reports and Contests; Staff and roles and App settings are offered to admins only.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B46  | Cloud thread (Claude Sonnet): the console sidebar links and its badges. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                           | Recorded in full                      |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Wed 23 Dec 2026 | B46 | Decided by Claude: the sidebar hides Staff and roles and App settings until admin_whoami says the caller is an admin (the server decides every call either way); the Reports badge is admin_overview's queue_total and a zero count shows no badge. Sanctions gets a link although 06 §1.3 does not list the page. | apps/console/src/components/Shell.tsx |
