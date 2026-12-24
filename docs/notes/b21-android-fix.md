# b21-android-fix

After the first android-e2e run (run 51470703424), which failed in the app build and then hung while keeping logs.

## CHANGELOG

### Fixed

- B21: a failed Android test run now ends soon, keeps the build output and rides out download refusals.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): time limits and the build log for the Android run. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude: the first run's log was lost, so the build error is not known. The two likely causes are both refused downloads (the Gradle zip from GitHub, which answered 403 that night, or Maven Central's 429): the first is retried, the second goes through the mirror and retries native-guard uses. The build's output is uploaded so the next run shows it. | this row         |
