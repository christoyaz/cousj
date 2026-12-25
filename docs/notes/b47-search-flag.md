# b47-search-flag

The search volume flag of design 08 §9 V-10, and the tests that walk the limits table of 08 §14.2.

## CHANGELOG

### Added

- B47: a setting for the search volume flag and a moderator read of the members past it.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B47  | Cloud thread (Claude Sonnet, Opus reviews): the search flag, the walk, PT-RATE-02/04. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Fri 25 Dec 2026 | B47 | Decided by Claude (technical): the search flag is `admin_list_search_flags` (moderator, MFA, not audited), computed from the rate-limit counters kept 48 h, counting trip and pin searches that ran; no new stored data. The console's security page that would show it is not designed in 06 and not built. | 08 §14.2         |
| Fri 25 Dec 2026 | B47 | Owed (found in review, not new here): the app words every rate limit as "try again in a minute"; the weekly contest cap needs its own sentence.                                                                                                                                                              | 08 §14.2         |
