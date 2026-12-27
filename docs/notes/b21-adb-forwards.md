# b21-adb-forwards

In Android run 52095653234 (27 Dec, API 36) one flow failed after 19 seconds, and every flow after it stopped before the
app's first screen loaded. The job log fits a device connection that dropped and lost its `adb reverse` forwards, but that is
not proven (the device log is in the run's files, which were not read here). Before each flow the Android runner now
puts back any forward the run started with and says so, and says when Metro does not answer. No flow, assertion or
limit changes. Not yet seen on a run.

## CHANGELOG

### Fixed

- B21: the Android phone run restores the device's way back to the test server before each flow.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Android runner repairs the device's link. |
