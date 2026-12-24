# b04-eas-actions

An Android build in Expo can be started from GitHub Actions.

## CHANGELOG

### Added

- B04: the workflow `eas-android-build` starts one Android build in Expo from `main`, by hand, after the student's
  approval.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B04  | Cloud thread (Claude Sonnet): `eas-android-build.yml`, its check, ADR 0029. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B04 | Decided by the student: Android builds are started from GitHub Actions in Expo, Free plan only, main only, in a protected environment. Claude (technical): the token is a secret of the environment `eas-build`, not of the repository. | ADR 0029         |
