# b71-cost-share-trips

B71, the locked amount on a ride's row under Trips (M12). `features.pricing` stays off.

## AI-USAGE

| Date            | Step | What was done                                                       |
| --------------- | ---- | ------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B71  | Cloud thread (Claude Sonnet 5.6): the Trips rows' line, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                              | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B71 | Decided by Claude: a Trips row says the lock ("at most"), or the settled amount; one read of 50 trips at most, upcoming first, so the oldest past rows can have none. | x3-pricing §4.2  |
