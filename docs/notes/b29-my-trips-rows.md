# b29-my-trips-rows

A driver's rows in My trips: the weekly line, and who rode on a finished drive (B29, B36; 05 M12).

## CHANGELOG

### Fixed

- B29: My trips marks a driver's repeating trip with its weekly line.
- B36: a finished drive in My trips no longer says "0 passengers".
- B36: a passenger's cancelled seat in My trips carries the driver's reason for cancelling the trip.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the weekly flag and passenger count of a driver's row. |

## decisions-log

| Date            | Id          | Decision                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B29-MYTRIPS | list_my_trips marks only the driver's row weekly; a passenger's seat is one day's until B37. An arrived or completed drive counts the seats that rode (disputed by its earlier status), capped at the car's seats; every other state keeps the seats taken. | design 05 M12    |
