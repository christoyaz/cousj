# b29-series-reads

`list_my_series` and `get_trip_series` (B29; 05 M12, M33). Database only.

## CHANGELOG

### Added

- B29: a member can read the weekly trips they drive and the weekly seats they hold, and a driver one weekly trip with its next dates and passengers.

## AI-USAGE

| Date            | Step | What was done                                                |
| --------------- | ---- | ------------------------------------------------------------ |
| Fri 25 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the two weekly trip read RPCs. |

## decisions-log

| Date            | Id               | Decision                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B29-SERIES-READS | Decided by Claude (easy to change): a weekly seat's holder reads the campus, direction, time and status of the weekly trip, not the driver's place label, days or seats. These reads give the rule to the driver only, and hide seats across a block. | design 03 §4.2   |
