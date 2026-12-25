# b50-search-flag

B50: the search monitoring flag of design 08 V-10 (database part). The setting `limits.search_flag_per_day` (default 150)
and `admin_list_search_flags(p_day)`, which lists for a moderator or admin the members whose searches on one Beirut day
are above it. It reads the daily rate-limit counters the two search functions already keep (the action, the member, the
day and the hits), so no search text, place or coordinate is stored and no table or column is added. The console page
that shows the list is a later part.

The call, for the console page: `rpc('admin_list_search_flags', { p_day })`, with `p_day` a `YYYY-MM-DD` date or left out for today in Beirut. It is
for a moderator or an admin with MFA (else `forbidden` or `mfa_required`). `p_day` may be today or up to 2 days back, as
the counters are purged 48 hours after their day; a future day or an older one is `invalid_input` (`field: day`). It
answers `{day, threshold, total, rows}`: `threshold` is `limits.search_flag_per_day`, `total` the number of flagged
members (the caller left out), `rows` at most 50 of them, most searches first, each `{user_id, display_name, searches}`
with `searches` an integer above the threshold. No row holds a search text, a place or a coordinate. Each read is audited as
`search_flag.view` with `{day, result_ids}` (the ids it returned, at most 50), as `user.search` is, because the list shows
names. The setting's minimum is 50 (06 AC-16), default 150.

## steps-status

```yaml
steps:
  B47:
    status: in-progress
    notes: Limits for contests and live starts, and the search flag's server part (the console page is later); T-CAMP-6 and search EXPLAIN evidence absent; campus sweep never run.
```

## CHANGELOG

### Added

- B50: a moderator can list the members who searched more than the daily flag count (counts only).

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): search flag setting and admin_list_search_flags, tests, design. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): the search flag reads the existing daily rate-limit counters (both search functions added, strictly above the threshold, the caller left out) instead of a new table, so it stores no more than the count design 08 V-10 allows.                                                                                                                                                                                                                                                                                                                                                                                | 08 V-10          |
| Fri 25 Dec 2026 | B50 | Decided with the PC manager (review of this PR): each read of the list is one audit row, `search_flag.view` with the day and the ids returned; the setting's minimum is 50 so the page cannot list up to 50 members by name each day (06 AC-16). The member's data export names the read under who accessed their data (`private.export_data` gains one branch, as the rule of 03 §4.10 says: a new staff-read code is added there by hand); the privacy notice is not changed here and a sentence for it goes to the student. Known and accepted: an admin who was flagged can see their own id in `admin_list_audit`, as with `user.search`. | 06 §6.1, AC-16   |
