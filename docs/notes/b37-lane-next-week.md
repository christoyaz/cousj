# b37-lane-next-week

The phone flow for "next week's booking appears" (find-weekly's second half).

## CHANGELOG

### Added

- B37: the phone flow `find/weekly-next-week`: a passenger with a weekly seat finds next week's ride under Trips.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the next-week phone flow and its setup, the setup checked on a local stack. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B37 | Decided by Claude: the next-week check is its own `core` flow. The lane gives a fictitious passenger a weekly seat as a row and runs the materialiser with a clock a week ahead, since no flow can wait that long. B37's "one path from the request to next week's booking" is not met by it: the request and accept half is `find/weekly-request.yaml`, not in `core`. Neither flow has run on a device or an emulator yet. | this row         |
