# b31-home-contest-window

Home keeps the loaded next ride and attention line when a re-read on focus fails (05 M11, S0-88): a first read that fails is `error` and Home then draws the card at rest. The driver's absent sheet (M39) says the server's real contest window ("within 24 h", "within 3 min" in the demo) in place of a fixed "24 h", read once with the member's own table read of `app_settings` and left unsaid while it is not read (found in the screen-state and demo-walk audits of 24 Dec 2026).

Known and not built here: 05 M11 §4.1 S-ERR also asks for a "Couldn't refresh" strip with Try again after a failed re-read while online; Home draws only the offline notice, as it did for a return to the foreground. Design 05 M39 now has an as-built line for the window.

## CHANGELOG

### Fixed

- Mobile: Home keeps the loaded next ride and attention line when a re-read on focus fails (05 M11, S0-88); a first read that fails is `error` and Home then draws the card at rest.
- Mobile: the driver's absent sheet (M39) says the server's contest window ("within 24 h", "within 3 min" in the demo) in place of a fixed "24 h"; it claims no length while the setting is not read.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B31  | Cloud thread (Claude Sonnet): Home keeps its data, absent sheet window. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full                                                                                             |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B31 | Decided by Claude (technical): the absent sheet reads `contest.window` with the member's own table read (the policy lets members read rows of visibility member, 02 §12.2) and shows no length until it is read, rather than a new server field. `home-queries.test.tsx` now asserts that a failed read on focus keeps the loaded Home (05 M11, §4.1 S-ERR), where it asserted the opposite. | `packages/api-client/src/contest-window.ts`; `apps/mobile/src/features/home/__tests__/home-queries.test.tsx` |
