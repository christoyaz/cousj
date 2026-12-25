# b47-campus-sweep

The campus sweep on the emulator: `android-e2e` with the suite `sweep` runs find-01 once per active campus.

## CHANGELOG

### Added

- B47: `android-e2e` with the suite `sweep` runs find-01 once for every active campus on the seeded local stack. Each run types its own campus's trip: day, arrival time, driver and starting common spot. A campus with no such trip fails the run.

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the campus sweep on the emulator and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                       | Recorded in full         |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Fri 25 Dec 2026 | B47 | Decided by Claude (technical): until the gate can sweep staging with a phone, the sweep runs on the emulator against the seeded local stack. find-01 takes the common spot by name, and asks for the earned mark only of a driver who has one. | tools/ci/campus-sweep.ts |
