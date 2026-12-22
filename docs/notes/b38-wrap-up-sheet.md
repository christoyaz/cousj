# b38-wrap-up-sheet

B38 (DS-07): M40, the wrap-up sheet over the trip day, for the driver and a booked passenger. Notes as built are in
05 M40. `getTripWrapUp` had no caller until now.

## CHANGELOG

### Added

- B38: the wrap-up sheet (M40) opens over the trip day once the trip has arrived: the arrival time and, for each seat,
  its result (dropped off, on time, minutes after the promise and the late-arrival mark, absent, under review).

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the wrap-up sheet (M40) over the trip day, both views. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full                  |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Tue 22 Dec 2026 | B38 | Decided by Claude (design): M40 opens as a `MandatorySheet` with Done over M36 whenever the trip is `arrived` or `completed`, so a finished trip keeps its result each time its day opens; the title says "Trip finished {{time}}" for a trip from a campus, since it ends at a drop-off, not at the campus (05 M40 wrote "Arrived at CST" only); a passenger reads the minutes after the promise, the late-arrival mark being the driver's. A seat measured up to 5 minutes late with no mark standing reads "On time" (05 M40 "≤ 300 s nothing"). While the sheet is up the day behind it is hidden from the screen reader. Contest (M41), money (X6) and Rate (X4) are owed; also owed: a seat change that arrives with no status change does not re-read the sheet (05 §8 lists `wrapUp` on the `trip:` topic), and an auto-closed trip's title shows the job's clock, not an arrival nobody recorded (`arrival.source` is `cron`). | `docs/notes/b38-wrap-up-sheet.md` |
