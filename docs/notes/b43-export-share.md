# b43-export-share

"Save or share" opens the phone's share sheet with the export file (B43).

## CHANGELOG

### Changed

- B43: "Save or share" downloads the data export and opens the share sheet; the copy on the phone is removed once it has been handed over (on Android at the latest at the next start or sign-out).

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the export's download and share sheet, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B43 | Decided by Claude. M60 is built as designed, with expo-file-system and expo-sharing, replacing the browser download of part 4b. A new development build is needed before the phone shows it. | ADR 0027; 05 M60 |
