# b24-about-you-gate

The boot gate lets an active member stay on About you (M06b), and sends a member who has just accepted "Before you start" there. This is the gate part the About you notes (`b24-about-you`, `b24-about-you-screen`) left for the student's line-by-line read (08 §23.1).

Notes as built:

- `isAllowed(active, '/about-you')` is true: `/about-you` leaves `STATE_PAGES` (the pages no other state may stay on). `needsOnboarding` already allowed it. No other state may stay on it (`signedOut`, `updateRequired`, `restricted`, `unreachable`), and `/charter` stays closed to an active member. `update_my_profile`, which the page saves through, takes an active member only (`private.assert_active_member`), so the page can only follow "Before you start".
- `bootHref(state, from)` takes the path being left. An `active` member still on `/charter` lands on `/about-you`; everyone else lands where they did. Why: confirm_age_18 flips the boot state to `active` while M06's page is still up, and `BootRedirect` then replaced `/charter` with the index at the same moment M06's Continue replaced it with `/about-you`; the index won, so the page was never reached (shown by `charter-route.test.tsx` on the real gate). With one target the two moves agree. M06's own already-onboarded way (nothing left to accept: finished on another phone, or a deep link to `/charter`) now goes to `/about-you` too, so the gate and the page never pick different pages; About you skips itself to the index when the profile holds both. Sign-out from M06 still goes to the index.
- Design 05 §3.1's route tree gives `(onboarding)` to `needsOnboarding` only; `/about-you` now also opens for `active`. The tree is not amended in this pull request (a design file is a critical change of its own); 08 §5.10's "nothing else is asked at first run" was already out of date with M06b (S0-141).
- Authorisation is untouched: this gate is a UX guard only (the server decides). Nothing in `features/auth`, `complete_onboarding`, the sign-in lock or the hook changes; no new call, table, permission or dependency.
- Proof: `boot-href.test.ts` (an active member may stay on `/about-you`; no other state may; `bootHref` with and without a path) and `charter-route.test.tsx`, which runs M06 on the real gate and root layout: a member with no faculty or campus ends on About you and stays there; one holding both ends on the index.

## CHANGELOG

### Fixed

- B24: "Before you start" now leads on to "About you" for a new member: the boot gate lets an active member stay on that page and no longer sends them to Home from the charter first.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B24  | Cloud thread (Claude Sonnet): changed the boot gate for About you; found the redirect race in a real-gate test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                            | Recorded in full                   |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Tue 22 Dec 2026 | B24 | Decided by Claude, for the student's line-by-line read (08 §23.1): the gate lets an active member stay on About you, and an active member leaving `/charter` is redirected to `/about-you`, not Home, so the gate and M06's Continue agree. A gate change is left unmerged for the student to read. | `docs/notes/b24-about-you-gate.md` |
