# b72-impact-summary

Impact USJ part 2: the totals a member reads, and its commute answer.

## CHANGELOG

### Added

- B72: a member can read its impact figures and USJ's totals, and answer how it would usually travel (database only,
  off with `features.pricing`).

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B72  | Cloud thread (Claude Sonnet): impact totals, summary and answer calls, and their tests. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Recorded in full               |
| --------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Thu 24 Dec 2026 | B72-2 | The impact summary. A member's own figures cover every semester and the seats it rode (a driver's own drives are not counted). "All of USJ this semester" runs 1 September to 31 January, then 1 February to 31 August. It does not move with each ride: it advances in steps, each holding at least 5 different passengers, so two reads never differ by one person's ride. No per-campus totals yet (05 M15b asks only for all of USJ; 02 §7.1 names campus totals, which come with the console block, as does the faculty breakdown); the call reads the records and not the view, since distinct passengers cannot be added across months. A figure with no record, and a money figure with any unpriced ride, is null, never zero, so the app says "not available yet" (routing off records nothing). Both calls are off with `features.pricing`. The demo seed still needs an X3 extension (direct distances) before the demo shows figures. NOT READY TO LAND: after a member deletes its account a step can move so that one other person's ride shows; the fix needs a stored step, which the design does not have, so it waits for the student. | Design 02 §7.1, 04 §8, 05 M15b |
