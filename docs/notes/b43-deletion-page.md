# b43-deletion-page

B43 part 5f, the page for a member who signs in while a deletion is scheduled (03 §3.18: "the app shows a 'deletion scheduled'
page"), rebuilt on main after the delete page (parts 1 to 4) and the privacy notice v3 had landed. The boot gate gets a state of its own, `deletionScheduled`, decided before every other account state (an update or maintenance still comes first online), from the date the
server gives (`deletion_due_at`); the date is cached beside the account state cache (a second key, so 05 §7.6's four fields stay as
they are) and removed at sign-out. The gate allows only the page, the public pages and the day and navigation pages of a trip, so
a driver whose trip still runs can finish it; the page offers that trip from `get_deletion_blockers()`. Its sentences are the ones the student approved on Thu 24 Dec 2026 for the delete page and the goodbye page (the date with "or later if ...", never before the seventh day, the one-way code while a report, suspension or ban stands, and a trip you are on keeps going). New text, for the student to read: the button "Open my trip" and the line "We could not check whether a trip of yours is still running." (with the existing "Try again") shown when no list of running trips has been read yet and it cannot be read (a list read earlier stays on the page). The page scrolls, and reads that list again when it is focused again and when the app returns to the foreground. Choices for the student (design 05, M09): the data export is closed in this state, though 05 §3.1 keeps it open for a suspended or banned member; Message and the driver's card on a trip's day page lead back to this page.

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-deletion-page-boot.txt`, `red-deletion-page-screen.txt` (the page and the boot state, 24 Dec) and `/mnt/project-files/lanes/B43-deletion/part-9/red-scheduled-wording.txt` (5 tests red against the approved wording before the texts and tests were reworked, 25 Dec) and `part-9/red-review-fixes.txt` (6 tests red before the review fixes: Try again, re-read, scrolling, write order of the date).

## CHANGELOG

### Added

- B43: a member whose deletion is scheduled sees a "deletion scheduled" page with the day it completes, and can still finish a trip being driven.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built the deletion-scheduled boot state and page (test first); Opus critique at pull request time. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                        | Recorded in full                   |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Fri 25 Dec 2026 | B43 | The deletion-scheduled page reuses the sentences the student approved on 24 Dec for the delete page and goodbye, and adds only "Open my trip" and a line with Try again when the running-trip list cannot be read; the data export stays closed in this state until the student says otherwise. | docs/design/05-mobile-app.md (M09) |
