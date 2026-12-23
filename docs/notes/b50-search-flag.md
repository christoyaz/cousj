# b50-search-flag

B50: the search monitoring flag of design 08 V-10 (database part). The setting `limits.search_flag_per_day` (default 150)
and `admin_list_search_flags(p_day)`, which lists for a moderator or admin the members whose searches on one Beirut day
are above it. It reads the daily rate-limit counters the two search functions already keep (the action, the member, the
day and the hits), so no search text, place or coordinate is stored and no table or column is added. The console page
that shows the list is a later part.

## CHANGELOG

### Added

- B50: a moderator can list the members who searched more than the daily flag count (counts only).

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): search flag setting and admin_list_search_flags, tests, design. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): the search flag reads the existing daily rate-limit counters (both search functions added, strictly above the threshold, the caller left out, not audited) instead of a new table, so it stores no more than the count design 08 V-10 allows. | 08 V-10          |
