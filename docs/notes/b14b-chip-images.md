# b14b-chip-images

The first part of the map chips: the drawing module and the numbered stops (design 07 §6.4).

## CHANGELOG

### Added

- B14b: a route map numbers its stops, drawn on the phone in its own font.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B14b | Cloud thread (Claude Sonnet): the chip-image module, its hook and the stop numbers. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B14b | Decided by Claude (technical): colours and circle sizes are passed to `chip-image` from the app's tokens; the module also has `removeChipImage`, confined to its own cache directory; the cluster teardrop is left to Home's clustering part. | 07 §6.4          |
