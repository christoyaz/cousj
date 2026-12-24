# b21-android-fix

After the first android-e2e run (run 51470703424), which failed in the app build and then hung while keeping logs.

## CHANGELOG

### Fixed

- B21: a failed Android test run now ends at once, keeps the build output and retries the Gradle download.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): time limits and the build log for the Android run. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude: the first run's log was lost, so the build error is not known. The Gradle download (GitHub release files, which answered 403 that night for another job) is the likeliest cause and is retried three times. The build's output is uploaded so the next run shows it. | this row         |
