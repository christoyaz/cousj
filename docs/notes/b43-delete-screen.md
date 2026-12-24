# b43-delete-screen

B43 part 5e, the app side of M61 (05 M61; 03 §3.18), stacked on `b43-delete-api`. The Delete my account page tells the member what happens
right away and what happens between day 7 and day 10 (never before the seventh day, by the tenth), lists what still runs (never a blocker), and asks for the typed USJ e-mail. The flow
(`delete-account.ts`) asks the server, signs in again once when it answers `reauth_required` (the provider's `login` prompt, through the
sign-in of M02), asks again, and only then wipes this phone; the goodbye page (`auth/goodbye`, unguarded) shows the due date and says it is never before the seventh day. `seat_appeared`
is said in plain words. No server call is new, so nothing joins the PT-BOPLA-03 sweep.

Texts checked against main's code on 24 Dec (retention cover, notice lines): the deleted list names the profile, saved home point, blocks, push addresses, notifications, the messages sent and the cancel, no-show and late records; what stays names finished trips and bookings, reports and disagreements (a copy of the filing keeps names as filed until the report is deleted, 12 months after it closes), moderators' decisions and the consent records marked withdrawn for 12 months (that 12-month removal is not on main yet). The page pads above the keyboard (`KeyboardAvoidingView`, test first). Landing waits for three things that are not on main yet, because the texts promise them: the 12-month removal of consent records, the removal of a report 12 months after it is closed (`b43-retention-records`), and the saved home point (796, `step/b26-home-point`; its deletion is tested on that branch). Accepted lows from the review: a member who leaves the different-account page by hardware back or an unfinished onboarding stays signed in as the other account with nothing deleted (05 §6.13 step 2 says to sign out); a late callback after a successful step-up can go Home (a refusal is covered); the Delete button ignores a press while a request runs; a member with a deletion already scheduled sees the ordinary form until the boot gate's page (a later part). Main was merged in by hand in the sign-in files (`CallbackRoute`, `sign-in.ts`): main's `dismissTo`, `WELCOME_REFUSED` and exchange limit kept with the step-up return.

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-flow.txt`, `red-delete-screen.txt`, `red-delete-route.txt`, `red-goodbye.txt`; `/mnt/project-files/lanes/B43-deletion/part-7/red-delete-keyboard.txt`.

## CHANGELOG

### Added

- B43: Delete my account (M61) and the page shown after the deletion was scheduled.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built M61's flow, screen, route and goodbye page (test first); Opus critique at pull request time. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                | Recorded in full             |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Thu 24 Dec 2026 | B43 | M61 wipes the phone only after the server accepted; a step-up sign-in that is cancelled changes nothing; the goodbye page is unguarded. | docs/design/05-mobile-app.md |
