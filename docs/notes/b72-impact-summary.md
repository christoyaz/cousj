# b72-impact-summary

Impact USJ part 2b: USJ's totals of this semester, published in steps.

## CHANGELOG

### Added

- B72: a member can read USJ's Impact totals of this semester; they move only in steps of at least five passengers
  (database only, off with `features.pricing`).

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B72  | Cloud thread (Claude Opus): USJ's impact totals in stored steps, the nightly job, and their tests. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full                      |
| --------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Thu 24 Dec 2026 | B72-3 | The student's decision, 24 Dec 2026 (design 02 §6.11.7 did not have the table): "yes, the small table with only a semester and a day, no member". `private.impact_steps` holds `semester` and `closed_through`, nothing else, and no API role reads it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Design 02 §6.11.7                     |
| Thu 24 Dec 2026 | B72-4 | "All of USJ this semester" (1 September to 31 January, then 1 February to 31 August) in `get_impact_summary()`. A live sum would show one person's ride between two reads, so the totals move in steps: a nightly job closes a Beirut day once it is over (with one hour of margin) and the records frozen since the last closed day hold at least 5 different passengers. The closed day is stored, so a deleted account no longer moves it (before, one other person's ride could show); a deleted passenger never counts towards the 5; past semesters' days are deleted. Null before the first step, and money is null while a ride has no price. No per-campus or faculty totals yet (they come with the console block); `private.impact_totals` has no small-group floor, so its reader must add one. | Design 02 §6.11.7, §7.1, 03 §6, 04 §8 |
