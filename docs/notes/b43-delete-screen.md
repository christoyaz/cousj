# b43-delete-screen

B43 part 5e, the app side of M61 (05 M61; 03 §3.18), stacked on `b43-delete-api`. The Delete my account page tells the member what happens
right away and what happens within 10 days, lists what still runs (never a blocker), and asks for the typed USJ e-mail. The flow
(`delete-account.ts`) asks the server, signs in again once when it answers `reauth_required` (the provider's `login` prompt, through the
sign-in of M02), asks again, and only then wipes this phone; the goodbye page (`auth/goodbye`, unguarded) shows the due date. `seat_appeared`
is said in plain words. No server call is new, so nothing joins the PT-BOPLA-03 sweep.

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-flow.txt`, `red-delete-screen.txt`, `red-delete-route.txt`, `red-goodbye.txt`.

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
