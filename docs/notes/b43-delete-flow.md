# b43-delete-flow

B43 part 5e, the flow of M61 (05 §6.13; 03 §3.18), part 2b of the delete screen, after `b43-delete-stepup`. `delete-account.ts` asks the
server for the deletion, signs in again once through the step-up when it answers `reauth_required`, checks that the new session is the same `auth.uid()`
(another account: nothing is requested, and the page, in part 3, offers its Sign out), asks again, and wipes this phone only after the server accepted; a
step-up that is cancelled changes nothing. Its ports (`delete-account-ports.ts`) wire it to the Supabase client, the step-up sign-in, the public config and the local sign-out. No screen is reachable yet: the pages (3)
and the routes (4) follow. Sign-in code is critical: the reviews and the critique are on the pull request.

Accepted low from the review of the whole stack: a member who leaves the different-account page by hardware back or an unfinished onboarding stays signed in as the other account with nothing deleted (05 §6.13 step 2 says to sign out).

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-flow.txt`.

## CHANGELOG

### Added

- B43: the flow of Delete my account: ask, sign in again once when asked, check the same account, ask again, then wipe this phone (not shown yet).

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built M61's flow and ports (test first); Opus critique, Round 2 and security review. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                | Recorded in full              |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Thu 24 Dec 2026 | B43 | M61 wipes the phone only after the server accepted; a step-up sign-in that is cancelled changes nothing; the second sign-in must be the same account, and every request is pinned to the account that started the flow. | docs/notes/b43-delete-flow.md |
