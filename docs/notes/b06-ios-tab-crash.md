# b06-ios-tab-crash

The iPhone app no longer closes at start when a tab's selected image is ready before its plain one (issue #74, B06).

## CHANGELOG

### Fixed

- B06: the iPhone app closed at start-up when the tab bar's selected image loaded before the plain one; the bar now gets its images only once all of them are ready.

## AI-USAGE

| Date            | Step | What was done                                                                                                             |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B06  | Cloud thread (Claude Sonnet): fixed the iPhone tab-bar crash the PC manager found in the run's files; test reproduces it. |

## decisions-log

| Date            | Id  | Decision                                                                                                 | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B06 | Decided by the student: yes to downloading the files of iPhone run 3 (passed on by the PC manager, #74). | Issue #74        |
