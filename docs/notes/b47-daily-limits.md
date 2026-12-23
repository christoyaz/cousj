# b47-daily-limits

The limits of design 08 §14.2 that were missing or written into a function, and tests that walk the table.

## CHANGELOG

### Added

- B47: settings for the daily message, weekly contest, per-trip live start and search flag limits, and a moderator
  read of the members past the search flag threshold.

### Changed

- B47: a trip can be edited 10 times a day, counted per trip (it was 20 a day per driver).

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the missing limits, their tests, PT-RATE-01/02/04. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by the coordinator (corrects the B36 entry of Tue 15 Dec 2026): trip edits are limited to 10 per trip per day, as 08 §14.2 says; 20 per driver was chosen when that row was missed.                                                                                                                                                                                           | 08 §14.2         |
| Wed 23 Dec 2026 | B47 | Decided by Claude (technical): the search flag is `admin_list_search_flags` (moderator, MFA, not audited), computed from the rate-limit counters kept 48 h, counting trip and pin searches that ran; no new stored data. The console's security page that would show it is not designed in 06 and not built.                                                                          | 08 §14.2         |
| Wed 23 Dec 2026 | B47 | Decided by Claude (technical): live starts are counted from the trip's `live_sessions` rows, so an open session returned again is not a new start, and a session the server ended (`roster_changed`, `switched_off`) does not count, since 08 L-6 makes the app start again; the refusal names the setting and its value and carries no `retry_after_s`, since waiting does not help. | 08 §14.2         |
