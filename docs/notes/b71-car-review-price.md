# b71-car-review-price

The seat cost reads the car review (x3 §3.2 and §4.3). `features.pricing` stays off.

## CHANGELOG

### Changed

- B71: a rejected car's seats cost nothing, including ones already accepted; a car waiting for review is capped.

## decisions-log

| Date            | Id         | Decision                                                                                                                                                  | Recorded in full |
| --------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B71-CAR-01 | Decided by Claude: a category default car the review never saw stays capped; a later approval does not price a stopped trip or raise a lock again.        | This note        |
| Sun 27 Dec 2026 | B71-CAR-02 | Decided by Claude: publishing a series with no date made yet still compares a cap with the capped category figure for an approved default car (stricter). | This note        |
| Sun 27 Dec 2026 | B71-CAR-03 | Decided by Claude after the security review: only the driver is told a car was rejected; others read a missing car.                                       | This note        |

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Sun 27 Dec 2026 | B71  | Cloud thread (Claude Sonnet): the car review reaches the price. |
