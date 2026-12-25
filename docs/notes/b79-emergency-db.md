# b79-emergency-db

X5's database half (B79): the emergency numbers setting and the trip share card, off behind `features.urgence`.

## CHANGELOG

### Added

- B79: the `urgence.numbers` setting (112, 140, 125, each with its source and check date) and `get_trip_share_card`,
  both off behind `features.urgence`.

## AI-USAGE

| Date            | Step | What was done                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B79  | Cloud thread (Claude Sonnet): the setting, its write-time rules and the share card, tests first; matrix rows. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B79 | The student: extras start now, before G-Q, each off behind its flag until the student approves it; X5 first. B79 therefore goes ahead before B78's sign-off; the board check reaches the student in one batch.                                                                                                                                        | 05 M50           |
| Thu 24 Dec 2026 | B79 | Decided by Claude (technical). The share card is for a live trip only, never across a block; it has no car fields until X1 stores a vehicle. The ref is the first four characters of the trip id, so nothing new is stored. The numbers' rules run in a trigger on `app_settings`; the check date is research 09's, Sat 26 Sep 2026 (§7.1's sources). | 03 §4.7          |

## steps-status

```yaml
steps:
  B79:
    status: in-progress
    notes: 'database part: the numbers setting and the share card; the screen follows'
```
