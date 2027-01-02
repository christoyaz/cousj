# b38-trip-day-half-rows

At half, the driver's trip day shows the other stops and the campus above the buttons.

## CHANGELOG

### Fixed

- B38: on the trip day, the other stops and the campus no longer stay behind Start trip when the driver opens the sheet to half, as far as the screen has room.

## AI-USAGE

| Date           | Step | What was done                                                                                                |
| -------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Sat 2 Jan 2027 | B38  | Cloud thread (Claude Opus): the last stop row under Start trip, found by the Android tour (run 53307977536). |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                            | Recorded in full |
| -------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 2 Jan 2027 | B38 | Fault named by the PC manager, built by Claude: M36's half asks for the measured height of its rows (`halfRoom`), since its peek alone passes mid-screen. The peek stays the next stop only (S0-113), with the rows behind the bar. | design 05 M36    |
