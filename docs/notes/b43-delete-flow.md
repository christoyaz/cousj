# b43-delete-flow

B43 part 5e, the flow of M61 (05 §6.13; 03 §3.18), part 2 of 4 of the delete screen, stacked on `b43-delete-api`. `delete-account.ts` asks the
server for the deletion, signs in again once when it answers `reauth_required` (the provider's `login` prompt and `max_age=0`, through the
sign-in of M02), checks that the new session is the same `auth.uid()`, asks again, and wipes this phone only after the server accepted; a
step-up that is cancelled changes nothing. Its ports (`delete-account-ports.ts`) wire it to the Supabase client, the sign-in and the local sign-out. The sign-in
exchanges the code even though a session exists while a step-up runs (`isStepUpRunning`), and the callback route goes back to M61 after a
step-up or a refusal. No screen is reachable yet: the page, its routes and the goodbye page come in the next two parts.

Main was merged in by hand in the sign-in files (`CallbackRoute`, `sign-in.ts`): main's `dismissTo`, `WELCOME_REFUSED` and exchange limit kept with the step-up return.
The part is critical (sign-in code): two review rounds, the security review and the critique are on the pull request.
Accepted lows from the review of the whole stack: a member who leaves the different-account page by hardware back or an unfinished onboarding stays signed in as the other account with nothing deleted (05 §6.13 step 2 says to sign out); a late callback after a successful step-up can go Home (a refusal is covered).

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-flow.txt`.

## CHANGELOG

### Added

- B43: the sign-in can be repeated once to confirm a request to delete the account, and the flow that uses it.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built the step-up sign-in and M61's flow (test first); Opus critique, Round 2 and security review. |

## decisions-log

| Date            | Id  | Decision                                                                                                 | Recorded in full             |
| --------------- | --- | -------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Thu 24 Dec 2026 | B43 | M61 wipes the phone only after the server accepted; a step-up sign-in that is cancelled changes nothing. | docs/design/05-mobile-app.md |
