# b06-ios-lane-group

The iOS lane reads the app's public values from the Codemagic variable group `ios_lane` (09 §5.5).

## CHANGELOG

### Changed

- B06: the iOS simulator lane reads the staging address and publishable key from the Codemagic group `ios_lane`, and stops early when one is missing or wrong.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the ios_lane variable group in the iOS lane. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B06 | Decided by Claude (technical; asked by the PC manager): the two fictitious values leave codemagic.yaml, so none can override the group's (Codemagic documents no order between them); the test that pinned them now runs the workflow's own check of the group's values. | 09 §5.5          |
