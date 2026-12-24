# b21-android-crash-stop

An Android flow whose app had crashed waited out its limits and failed on a missing button.

## CHANGELOG

### Fixed

- B21: an Android flow stops at once, with the crash text, when the app crashes, and is not run a second time.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the flow runner watches the device's crash log, with tests. Not run on a device. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                 | Recorded in full            |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude: a flow under which the app crashed fails without its second try, so a crash is never reported as a flaky pass. A stricter check only. | `tools/ci/maestro-crash.ts` |
