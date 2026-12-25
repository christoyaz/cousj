# b21-android-compat

The Android flows run weekly on an older Android, with a small screen, large text, landscape and dark mode.

## CHANGELOG

### Added

- B21: the weekly `android-compat` run of the Android flows on Android 11 (small screen with large text, landscape,
  dark mode).

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): `android-compat` in `weekly.yml`, the display inputs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                               | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude (technical): `android-compat` runs on API 30, and its schedule waits for the repository variable `ANDROID_COMPAT` = `on`, so an unproven run cannot turn `main` red. | 09 §5.4          |
