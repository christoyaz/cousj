# b24-first-run-check

The faults of the first-run pages' deep check of Thu 24 Dec 2026, and the bell on Trips.

## CHANGELOG

### Fixed

- A refused account always reads "This account can't use CoUSJ." on the sign-in page, also after a restart during sign-in; "Signing you in…" shows as soon as the browser closes.
- "Before you start" draws the legal texts' headings, bullets and bold; Continue and Sign out stay busy until they are done, and Sign out is there when the terms cannot be read.
- "About you" no longer blocks a member when there is no faculty to choose; "Before you drive" has a back button; Trips has the notifications bell.
- The USJ logo on the sign-in and launch pages is drawn at its design width instead of about 1024 wide.

## AI-USAGE

| Date            | Step | What was done                                                                                          |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B24  | Cloud thread (Claude Opus): nine proven faults of the first run, sign-in and Trips fixed, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B24 | Decided by Claude: M03's route hands M02 one fixed word (`answer=refused`) and nothing of the link. M02 shows the red box only for that exact word and only to a signed-out member, so a crafted link can show the app's own refusal line and no more. Any other failure on that route still returns to the plain sign-in page. | this note        |
| Thu 24 Dec 2026 | B24 | Decided by Claude: with no faculty to choose from, About you goes on to Home with nothing saved, the rule Home already asks with; Home asks again once there are faculties.                                                                                                                                                     | this note        |
| Thu 24 Dec 2026 | B24 | Decided by Claude: while Sign out runs on "Before you start" it is busy, a second press does nothing, and the boxes and Continue are locked (05 M06 had no line).                                                                                                                                                               | this note        |
| Thu 24 Dec 2026 | B24 | Decided by Claude: in the terms box every heading of a legal text is drawn at one size, so none is larger than the text's own title; M66 keeps its three levels.                                                                                                                                                                | this note        |
