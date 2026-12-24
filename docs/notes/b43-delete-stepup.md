# b43-delete-stepup

B43 part 5e, part 2a of the delete screen (05 §6.13; 03 §3.18): the step-up sign-in. A step-up is the same sign-in as M02 asked again with the provider's `login` prompt and
`max_age=0` (`STEP_UP_PROMPT`), so a stale sign-in can be refreshed before a request that needs a recent one. While one is open (`isStepUpRunning`, a counter, so two overlapping step-ups
keep the mark until the last has settled) the sign-in exchanges its code although a session exists, because the shortcut of `exchangeOnce` (a session exists, the code was used) would swallow the code and
leave the old session. The callback route then goes back to the page that asked for it, or opens M61 when there is nothing to go back to; a refused callback while the member is signed in goes
back too. A refused callback whose stored session cannot be read, or does not answer within 3 s, counts as no session and leaves for the welcome page, never the splash. Nothing calls the step-up yet: the flow of M61 is the next part (`b43-delete-flow`).

Main was merged in by hand in the sign-in files (`CallbackRoute`, `sign-in.ts`) earlier: main's `dismissTo`, `WELCOME_REFUSED` and exchange limit are kept next to the step-up return. Sign-in code is critical: two review rounds, the security review and the critique are on the pull request. Accepted low: a late callback after a successful step-up can go Home (a refusal is covered).

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-flow.txt`, `/mnt/project-files/lanes/B43-deletion/part-7/red-stepup-lows.txt`.

## CHANGELOG

### Added

- B43: the sign-in can be repeated with a fresh-login prompt to confirm a sensitive request (not used yet).

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built the step-up sign-in (test first); Opus critique, Round 2 and security review, targeted checks. |

## decisions-log

| Date            | Id  | Decision                                                                                                                  | Recorded in full             |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Thu 24 Dec 2026 | B43 | A step-up exchanges its code although a session exists; a refused callback with an unreadable session leaves for welcome. | docs/design/05-mobile-app.md |
