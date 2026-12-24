# b21-android-lane

The Android flows can run on an emulator in GitHub Actions (B21, piece 1).

## CHANGELOG

### Added

- B21: the workflow `android-e2e` runs the Maestro flows on an emulator against the local stack, started by hand, with a
  flow runner that retries once, records and reports flaky and quarantined flows.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): `android-e2e.yml`, `maestro-run.ts`, the quarantine list. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude (technical): with no secret, the Android lane uses the local stack on the runner and a debug build, not staging and the `e2e` APK, and has no schedule until a run has passed (a red scheduled run stops the line). | 09 §5.6          |
