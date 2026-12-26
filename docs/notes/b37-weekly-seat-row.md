# b37-weekly-seat-row

The passenger's Trips row of a weekly seat says "Every `<day>`", as the design has it.

## CHANGELOG

### Fixed

- B37: a passenger with a weekly seat now sees "Every `<day>`" on that ride under Trips.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the missing weekly line on a passenger's row, pgTAP first, local stack. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B37 | Decided by Claude: a passenger's row is weekly while their weekly seat and the driver's series are both active, and the trip is not detached from the series (nothing sets that yet, so a one-day edit keeps the line); a skipped or cancelled day does not say so. | this row         |
