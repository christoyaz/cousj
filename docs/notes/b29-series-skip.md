# b29-series-skip

Skip or restore one date of a weekly series (B29, part b of the series calls).

## CHANGELOG

### Added

- B29: the server can skip one date of a driver's weekly series and bring it back.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): skip_series_date and restore_series_date. |
| Thu 24 Dec 2026 | B29  | Cloud thread (Claude Sonnet): brought onto main, numbered, landed.      |

## decisions-log

| Date            | Id          | Decision                                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B29-SKIP    | skip_series_date also takes a reason, the late ack and a request key; a trip already made is cancelled as cancel_trip does it. A date runs from today to the series' end, at most a year ahead. Skipping twice changes nothing. A suspended driver may skip, not restore.                                | design 03 §4.2   |
| Wed 23 Dec 2026 | B29-RESTORE | A date whose trip was cancelled cannot be brought back (invalid_state), empty or not, holiday or not: a series has one trip per date (02 §6.3). The driver can offer a one-off ride instead, and the app warns before a made date is skipped. A date leaving within the publish lead cannot be restored. | design 03 §4.2   |

## steps-status

```yaml
steps:
  B29:
    status: in-progress
    notes: 'Missing: update_trip_series and its screen scope, dst-reanchor job, list_my_series, get_trip_series.'
```
