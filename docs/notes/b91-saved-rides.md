# b91-saved-rides

B91, database part (X7): saved rides behind `features.saved_searches`, off.

## CHANGELOG

### Added

- B91: the server keeps up to five saved rides per member and tells them when a new trip their search would show serves one, at most once a day per saved ride (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                                            |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B91  | Cloud thread (Claude Sonnet): saved rides table, three calls, the matching job and its tests.            |
| Sat 26 Dec 2026 | B91  | Cloud thread (Claude Sonnet): the database part brought onto main; saved rides go at a deletion request. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B91 | Decided by Claude: a saved ride's weekday and time window are read on the latest arrival (to a campus) or the departure (from one), the instant search itself matches, instead of the departure in both directions.       |                  |
| Thu 24 Dec 2026 | B91 | Owed to the B97 gate, decided by Claude: the matching job's work per run has no overall cap (at most 20 searches per saved ride); it is measured, and capped if needed, before the flag is turned on.                     |                  |
| Thu 24 Dec 2026 | B91 | Decided by Claude: saved rides are matched by their own job every 5 minutes, which runs `search_trips` as the member and undoes its counters, rather than a second copy of search's rules or work inside publishing.      |                  |
| Sat 26 Dec 2026 | B91 | Decided by Claude: as for the home point (08 §20.11), a member's saved rides are removed when the account's deletion is asked, none is added while it is scheduled, and cancelling the deletion does not restore them.    |                  |
| Sat 26 Dec 2026 | B91 | Decided by Claude: a saved ride has its own lock-screen text, "A ride matches a saved ride" (`push.saved_search`), since "Your trip has an update" is wrong for a member with no trip there, and no day or time is shown. |                  |

## steps-status

```yaml
steps:
  B91:
    status: in-progress
    notes: 'database part merged, off; the M69 screens are next'
```
