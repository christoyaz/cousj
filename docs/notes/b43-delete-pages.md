# b43-delete-pages

B43 part 5e, the pages of M61 (05 M61; 03 §3.18), part 3 of 4 of the delete screen, stacked on `b43-delete-flow`. Pure screens, not reachable yet (their routes come in
part 4): the Delete my account page, the different-account page and the goodbye page, with their English texts. The page tells the member what happens right
away and what happens between day 7 and day 10 (never before the seventh day, by the tenth), names what can make it later than day 10 (a trip in progress, a seat under a
disagreement, a late arrival or no-show that can still be contested), lists what still runs (never a blocker) and asks for the typed USJ e-mail. The page pads above the keyboard
(`KeyboardAvoidingView`, test first). The goodbye page shows the due date, says it can be later when a trip, a seat under a disagreement or a late arrival or no-show is not over, and says in its own sentence that it is never before the seventh day (the Opus read found the first wording could be taken to allow an earlier deletion).

Texts checked against main's code on 24 Dec (retention cover, notice lines): the deleted list names the profile, saved home point, blocks, push addresses, notifications,
the messages sent and the cancel, no-show and late records; what stays names finished trips and bookings, reports and disagreements (a copy of the filing keeps names as
filed until the report is deleted, 12 months after it closes), moderators' decisions and the consent records marked withdrawn for 12 months. The texts promise three things, all on main now: the 12-month removal of consent records (PR 911, `20261224216000_b43_retention_consents.sql`), the removal of a report 12 months after it is closed (`20261224217000_b43_retention_reports.sql`) and the saved home point (796). The part that makes the pages reachable (part 4) lands after the privacy notice's next version (v3), so the notice and the page go out together.
The student approved the consent-records line on 24 Dec (11:31Z, through the PC manager) as "your consent records, without your name, marked withdrawn, for 12 months as proof"; the page words it as the sentence "Your consent records, without your name, stay marked withdrawn for 12 months as proof." A ban keeps the one-way code while it stands, so the page says so.

The student answered yes (Thu 24 Dec 2026, 16:33 Beirut, through the PC manager) to the four sentences that differ from the first approved notice, and they are on the page as sent: the one-way code while a report, a suspension or a ban stands; "A trip you are on is in progress. Your account is deleted after it ends."; "A trip you are on right now keeps going until it ends; if you drive it, you can finish it."; "You may be asked to sign in again to confirm."

Accepted lows from the review of the whole stack: the Delete button ignores a press while a request runs (its route, in part 4, owns that state).

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-screen.txt`, `red-goodbye.txt`; `/mnt/project-files/lanes/B43-deletion/part-7/red-delete-keyboard.txt`.

## CHANGELOG

### Added

- B43: the pages of Delete my account and of the goodbye after a deletion was scheduled (not shown yet).

## AI-USAGE

| Date            | Step | What was done                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built M61's screens and texts (test first); Opus critique and a text check against the server's rules. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                     | Recorded in full               |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| Thu 24 Dec 2026 | B43 | The student's yes (16:33 Beirut): the delete page words a ban's one-way code, a trip you are on (not only driving), a trip right now that keeps going, and a possible new sign-in, as the true behaviour is. | docs/notes/b43-delete-pages.md |
