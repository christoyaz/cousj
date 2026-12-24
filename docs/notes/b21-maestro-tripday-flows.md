# b21-maestro-tripday-flows

The Maestro flows `day-01`, `day-02`, `day-04` and `arr-02` (design 05 §19.2).

## CHANGELOG

### Added

- B21: the Maestro flows `day-01` (Absent greyed, then marked, and the passenger's notice), `day-02` (the Navigate chooser), `day-04` (the geofence arrival) and `arr-02` (a passenger contests the Absent mark), with the sub-flow `common/start-trip.yaml` (the workspace already lists `tripday/`). They are written from the screens on main and have not run on a device or an emulator. Only `day-02` is tagged `core` for the Android lane; `day-01`, `day-04` and `arr-02` need two personas or the seed's timing, and `arr-02` also needs `CLEAR_CHROME=yes` (an emulator) to clear Chrome between its two sign-ins. `common/reset-browser.yaml` is still in the folder, but no flow calls it. Left out: `day-05` (with the demo profile the auto-close ends the trip before an arrival 8 min after the promise), the expected navigation URL (no e2e URL logger) and the mock flag.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro phone flows day-01, day-02, day-04, arr-02 and sub-flows. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full       |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude: `day-05` is left to its own branch (it can only race the auto-close), since the demo profile's auto-close (planned arrival + 5 min, about departure + 30 min) ends the seed's trip before 8 min past its 40 min promise. `day-04` waits past the server's early-arrival limit instead of changing a setting. `day-02` asserts the chooser only, as the design's URL logger is not built. | e2e/maestro/ (headers) |
