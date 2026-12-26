# b32-lane-pin-flows

The two request-pin phone flows (find-02, find-03) made able to run on the Android lane.

## CHANGELOG

### Fixed

- B32: `find/post-pin-invited` and `find/two-campuses` can now run on the Android lane: the lane posts the pin they
  need, and find-02 has both halves (the driver invites, the passenger accepts).
- B28: the publish flow also runs for the second core campus (`publish/one-day-to-second-campus`, CSH).

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B32  | Cloud thread (Claude Sonnet): the find-02 and find-03 phone flows' setup; the pin SQL checked on a local stack. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sat 26 Dec 2026 | B32 | Decided by Claude: find-02 and find-03 join the `core` phone suite. The lane posts their request pin through `create_passenger_request` as a fictitious passenger, in place of posting it in the app. find-03's pin is for CST at the CSM trip's own day and time, so that only the campus keeps it off that trip. | this row         |
