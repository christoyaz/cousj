# b38a-task-manager-patch

B38a, the live location on Android: the app crashed seconds after Start trip (Android run 51509266795) because
expo-task-manager schedules a persisted job, which Android refuses without `RECEIVE_BOOT_COMPLETED`, a permission the
app blocks on purpose. Fixed with a pnpm patch plus building the module and `unimodules-app-loader` from source (the prebuilt binary would ignore the patch; found in review) (ADR 0030); the permission and the guards are untouched. Only an
Android run proves it.

## CHANGELOG

### Fixed

- Android: the app no longer crashes after Start trip (the live location task's job is not persisted; patch for expo-task-manager 57.0.24, built from source with `unimodules-app-loader`).

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38a | Cloud thread (Claude Sonnet): pnpm patch for expo-task-manager's persisted job, its guard test, ADR 0030. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                    | Recorded in full |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B38a | The student, via the PC manager: do not add RECEIVE_BOOT_COMPLETED; patch expo-task-manager so its job is not persisted; a test fails if the patch is lost. | ADR 0030         |
