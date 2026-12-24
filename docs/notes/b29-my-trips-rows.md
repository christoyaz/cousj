# b29-my-trips-rows

A driver's rows in My trips: the weekly line, and who rode on a finished drive (B29, B36; 05 M12).

## CHANGELOG

### Fixed

- B29: My trips marks a driver's repeating trip with its weekly line.
- B36: a finished drive in My trips no longer says "0 passengers".

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the weekly flag and passenger count of a driver's row. |

## decisions-log

| Date            | Id          | Decision                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B29-MYTRIPS | list_my_trips marks only the driver's row weekly; a passenger's seat is one day's until B37. A drive's passengers are its bookings that are confirmed, boarded or completed (disputed counts by its earlier status), not the seats still taken. | design 05 M12    |
