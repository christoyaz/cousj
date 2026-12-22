# b24-about-you

First run gains its second page, "About you" (M06b, S0-141, S0-124b; DS-01): Faculty and Campus, then Home. Part 2 of 2: the route, the save and the hand-off (the screen is b24-about-you-screen).

Notes as built:

- `app/(onboarding)/about-you.tsx` re-exports `AboutYouRoute`. It reads `get_my_profile`, `list_faculties` and the active campuses, shows what the profile already holds as chosen, and saves both with `update_my_profile` (the same two calls as M44, through `useMyProfile`, `useSaveMyProfile` and `useFaculties`, now exported by the profile feature). Both are needed (no None), so Continue is grey until both are set. A member whose profile already holds both skips the page at once, and a list that fails to read is S-ERR in its own group.
- The page cannot come before "Before you start": `update_my_profile` calls `private.assert_active_member`, which refuses a member who has not finished the first run (`account_inactive`, reason `onboarding_incomplete`). So M06's Continue now ends at `/about-you` instead of `/`, after the boot run and Home's "How CoUSJ works" request. The page's own Continue goes to the index.
- Not landed here, needs the student's line-by-line read: `features/boot/boot-href.ts` lists `/about-you` in `STATE_PAGES`, so `isAllowed` sends an `active` member off it, and `BootRedirect` replaces it with the index. Until that line changes, M06's Continue still ends at the index and the new page cannot be opened by a member; the member sees M06's `replace('/about-you')` and the gate's `replace('/')` one after the other (a skeleton or Home mounting twice may show for a moment; no loop, and Home's "How CoUSJ works" request survives, since its flag is module-level). No test runs the real gate and M06 together on this path. The change needed is one line: let an `active` state stay on `/about-you` (take it out of `STATE_PAGES`, or allow it in the `active` case), with its `boot-href.test.ts` case. No server change, no change to `complete_onboarding` or the sign-in lock.
- The faculty hint repeats M44's wording (profile and person card only). The campus line says only the member sees it: `home_campus_id` is returned by `get_my_profile` alone (02 §6.1).
- Known gaps: a member who closes the app on this page boots as `active` and is never offered it again (02 says both choices are required to finish first run; the rule that would re-ask belongs to the gate); a campus the member holds that has since closed shows no chip checked, yet is sent again if the faculty is changed (the server accepts an unchanged closed campus), while a closed faculty is listed and checked.
- Not built: a pre-fill from the USJ sign-in claims beyond what the profile already holds (the demo identity gives neither, 02 §14.2), the home point row of S0-124b, and the campus choice in Edit profile.
- Not checked on a device.

## CHANGELOG

### Added

- B24: first run gains the "About you" page (Faculty and Campus); "Before you start" now leads to it. It opens for members once the boot gate lets an active member stay on it.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B24  | Cloud thread (Claude Sonnet): built the "About you" page and its hand-off from "Before you start". |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                    | Recorded in full              |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Tue 22 Dec 2026 | B24 | Decided by Claude: "About you" comes after "Before you start", as 05 draws it, because `update_my_profile` refuses a member who has not finished the first run. It saves through the existing profile call and skips itself when the profile holds both. The boot gate rule that lets an active member stay on it is left to the student's read (08 §23.1). | `docs/notes/b24-about-you.md` |
