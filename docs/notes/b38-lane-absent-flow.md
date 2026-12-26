# b38-lane-absent-flow

The absent phone flow (day-01) does both people's sides in one run, so the Android lane can run it.

## CHANGELOG

### Fixed

- B38: `tripday/absent` can now run on the Android lane: one run marks the passenger absent as the driver, then reads
  the notice as the passenger.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the day-01 phone flow rewritten to run both its sides. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                      | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B38 | Decided by Claude: day-01 joins the `core` phone suite as one run with two sign-ins, since the lane runs each flow file once and resets before every attempt. | this row         |
