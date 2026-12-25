# b43-deletion-page

B43 part 5f, the page for a member who signs in while a deletion is scheduled (03 §3.18: "the app shows a 'deletion scheduled'
page"), rebuilt on main after the delete page (parts 1 to 4) and the privacy notice v3 had landed. The boot gate gets a state of its own, `deletionScheduled`, decided first, from the date the
server gives (`deletion_due_at`); the date is cached beside the account state cache (a second key, so 05 §7.6's four fields stay as
they are) and removed at sign-out. The gate allows only the page, the public pages and the day and navigation pages of a trip, so
a driver whose trip still runs can finish it; the page offers that trip from `get_deletion_blockers()`. Its sentences are the ones the student approved on Thu 24 Dec 2026 for the delete page and the goodbye page (the date with "or later if ...", never before the seventh day, the one-way code while a report, suspension or ban stands, and a trip you are on keeps going); nothing else is new. No server change.

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-deletion-page-boot.txt`, `red-deletion-page-screen.txt` (the page and the boot state, 24 Dec) and `/mnt/project-files/lanes/B43-deletion/part-9/red-scheduled-wording.txt` (5 tests red against the approved wording before the texts and tests were reworked, 25 Dec).

## CHANGELOG

### Added

- B43: a member whose deletion is scheduled sees a "deletion scheduled" page with the day it completes, and can still finish a trip being driven.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built the deletion-scheduled boot state and page (test first); Opus critique at pull request time. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                       | Recorded in full             |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| Thu 24 Dec 2026 | B43 | 03 §3.18 names the deletion-scheduled page but gives no text: Claude wrote it from the published privacy notice, with the coordinator's go-ahead under the PC manager's delegation of 24 Dec; the student has not read it yet. | docs/design/05-mobile-app.md |
