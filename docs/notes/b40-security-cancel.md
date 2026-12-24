# b40-security-cancel

Staff cancel a trip for safety (B40).

## CHANGELOG

### Added

- B40: moderators can cancel a trip, or a repeating trip's coming days, for safety.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B40  | Cloud thread (Claude Sonnet): the safety cancellation and its tests; Opus critic. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                    |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B40 | Decided by Claude: the safety cancel follows 06 §9.3 (one trip, `occurrence` or `series_future`), not 03's older bulk list. `series_future` takes every occurrence not yet started and ends the series. Reports named with it stay open, since the sanction on the member is decided apart. |     |
| Thu 24 Dec 2026 | B40 | Decided by Claude: the audit list withholds who cancelled and why from an admin who is a party to a safety cancel (06 §9.11), and the inbox shows the message to the trip in full.                                                                                                          |     |
