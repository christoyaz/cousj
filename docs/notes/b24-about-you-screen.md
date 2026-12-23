# b24-about-you-screen

The screen of first run's second page, "About you" (M06b, S0-141, S0-124b; DS-01): Faculty and Campus. This part draws it from props; the route that reads and saves, and the hand-off from "Before you start", come in the next part.

Notes as built:

- `AboutYouScreen` shows the headline, a line, then Faculty and Campus, each a group of radio chips (no dropdown in `src/ui`, as M44's faculty is). Neither group has a None: the page asks for both (02 S0-124b), so Continue is grey until both are chosen, and busy while the save runs. A group that has not loaded is a placeholder and a failed one is S-ERR with Try again, so the other group stays usable.
- The faculty hint repeats M44's wording (profile and person card only). The campus line says only the member sees it: `home_campus_id` is returned by `get_my_profile` alone (02 §6.1).
- The page draws its own top inset and surface (as the other first-run pages do) and locks its chips while the save runs, so what shows is what was sent. Its text margins are 24 dp (the board); the action bar's own are 16.
- Nothing opens the screen yet: no route file, and `features/boot` is untouched. Part 2 adds `(onboarding)/about-you`, saves through `update_my_profile` (an active member only, so the page must come after "Before you start") and skips the page when the profile already holds both.
- Not checked on a device.

## CHANGELOG

### Added

- B24: the "About you" screen (Faculty and Campus choices) for first run's second page; not yet reachable.

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B24  | Cloud thread (Claude Sonnet): built the "About you" screen, part 1 of 2. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                   | Recorded in full                     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Tue 22 Dec 2026 | B24 | Decided by Claude: M06b draws Faculty and Campus as two groups of radio chips, not the two dropdowns 05 S0-141 names, as M44's faculty does: `src/ui` has no dropdown or list sheet. Both are needed, so there is no None. | `docs/notes/b24-about-you-screen.md` |
