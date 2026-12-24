# b36-past-passengers

My trips: a finished drive keeps the passengers it carried.

## CHANGELOG

### Fixed

- B36: a finished drive in My trips shows the passengers it carried instead of none.

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): `list_my_trips` counts who rode on an arrived or completed drive, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude: on an arrived or completed drive, M12's passenger count is the seats completed or under dispute, never more than the car's seats; a seat recorded absent or cancelled is not counted. | This note        |
