# b72-impact-mine

Impact USJ part 2a: a member reads its own figures and answers how it would usually travel.

## CHANGELOG

### Added

- B72: a member can read its own impact figures and answer how it would usually travel (database only, off with
  `features.pricing`).

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B72  | Cloud thread (Claude Sonnet): the member's own impact summary and answer calls, with tests. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full               |
| --------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Thu 24 Dec 2026 | B72-2 | `get_impact_summary()` gives the member's own figures (the seats it rode in the last 12 months that have a record; after that the booking no longer names it; a driver's own drives are not counted, and a ride on an estimated route has no record) and `community: null`: USJ's totals wait, because a live or stepped sum can be differenced to show one other person's ride and the fix needs storage the design does not have (the question is the student's). A figure with no record, and a money figure with any unpriced ride, is null, never zero, so the app says "not available yet" (routing off records nothing). `set_commute_counterfactual` stores the answer of 04 §8.1; both calls are off with `features.pricing`. The demo seed still needs direct distances before the demo shows figures. | Design 02 §7.1, 04 §8, 05 M15b |
