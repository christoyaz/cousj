# b21-screens-crash

The app no longer carries the known cold-start crash of react-native-screens 4.26.

## CHANGELOG

### Fixed

- B21: a crash at app start on Android, in react-native-screens' screen-removal listener (ADR 0031).

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): read the crash of run 51561858747 and backported a fix. |

## decisions-log

| Date            | Id  | Decision                                                                                                                   | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude (technical): patch react-native-screens 4.26.2 with upstream's fix rather than leave Expo's pinned line. | ADR 0031         |
