# b26-home-trip-states

The trip page, Find passengers and Home keep a way out and their data; the absent sheet says the real contest window (found in the screen-state and demo-walk audits of 24 Dec 2026).

## CHANGELOG

### Fixed

- Mobile: the trip page (M26) has a Back button in every state, and its first read and Find passengers' (M28) show a placeholder after 300 ms and a Back control when the read fails, in place of a blank page.
- Mobile: Home keeps the loaded next ride and attention line when a re-read on focus fails (05 M11, S0-88); only a first read that fails is the error page.
- Mobile: the driver's absent sheet (M39) says the server's contest window ("within 24 h", "within 3 min" in the demo) in place of a fixed "24 h"; it claims no length while the setting is not read.

## AI-USAGE

| Date            | Step | What was done                                                                                          |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B31  | Cloud thread (Claude Sonnet): trip page and M28 Back and placeholder, Home keeps data, contest window. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full                                                                                             |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B31 | Decided by Claude: the absent sheet reads `contest.window` with the member's own table read (the policy lets members read rows of visibility member, 02 §12.2) and shows no length until it is read, rather than a new server field. `home-queries.test.tsx` now asserts that a failed read on focus keeps the loaded Home (05 M11, §4.1 S-ERR), where it asserted the opposite. | `packages/api-client/src/contest-window.ts`; `apps/mobile/src/features/home/__tests__/home-queries.test.tsx` |
