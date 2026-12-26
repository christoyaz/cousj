# b95-admin-stats

B95 (X7), database part: `admin_stats`, the console's operational numbers for a period, behind `features.admin_stats`. Aggregates only, for a
moderator or an admin with MFA. The Impact USJ block is X3's.

## CHANGELOG

### Added

- B95: the numbers behind the console's Stats page (`admin_stats`), aggregates only, switched off.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B95  | Cloud thread (Claude Sonnet): the `admin_stats` RPC, test-first; reviews by Claude Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B95 | Decided by Claude: trip and seat figures are those of trips departing in the period (Beirut dates, both ends); requests, reliability events, reports and sanctions those created in it; fill rate leaves out cancelled and lapsed.        |                  |
| Sat 26 Dec 2026 | B95 | Decided by Claude, for the PC manager's condition (no hidden cell computable from the totals beside it): once a campus has 1 to 4 in a group of figures, every campus's figures of that group are "hidden"; one campus has no role split. | 06 §9.14         |
| Thu 24 Dec 2026 | B95 | Decided by Claude: a sanction carries no trip, so it counts for a campus through a report it names; the design names no flag for admin stats.                                                                                             |                  |
| Thu 24 Dec 2026 | B95 | Decided by Claude after review: with a small role cell, every cell of 5 or more is "hidden"; the all-campus role split ignores the period; no sanction that names a report the caller is a party to is counted.                           |                  |
| Sat 26 Dec 2026 | B95 | Accepted by Claude: totals of every campus stay exact, so with little data the by-campus table mostly reads "hidden"; two periods compared can still narrow down a role split or a count.                                                 | 06 §9.14         |
| Thu 24 Dec 2026 | B95 | Decided by Claude: the role split reads "Studying, Teaching, PSG staff", because the wording check bans "student" in every string; the check is unchanged.                                                                                |                  |
| Thu 24 Dec 2026 | B95 | Decided by Claude: one "By campus" table after the blocks, not one under each; each row says whether its campus is open, for the filter's "(closed)".                                                                                     |                  |
| Thu 24 Dec 2026 | B95 | Decided by Claude (technical): like every extra the Stats page lands off behind a new flag, `features.admin_stats`; the menu entry, the page and the read all refuse while it is off.                                                     | 06 §9.14         |
| Sat 26 Dec 2026 | B95 | Decided by Claude after review: with exactly 4 trips cancelled late, the late cancellations total is "hidden" (each trip writes one event, so "<5" would say 4).                                                                          | 06 §9.14         |

## steps-status

```yaml
steps:
  B95:
    status: in-progress
    notes: 'the admin_stats RPC and the console Stats page; the console page and the Impact USJ block (X3) are left'
```
