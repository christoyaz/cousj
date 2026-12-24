# b21-nightly-android

The nightly run can also run the Android flows (B21).

## CHANGELOG

### Added

- B21: the nightly runs the Android flows on an emulator whenever it runs the pull request suite, once the repository
  variable `ANDROID_NIGHTLY` is `on`. After a red Android run the next night runs again, at that night's API level.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the nightly's Android job and its tests. Not run yet. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude (technical): the nightly's Android run waits for the variable `ANDROID_NIGHTLY`, since no full core run has passed on main yet and a red scheduled run stops the line. No console job of its own. | 09 §5.6          |
