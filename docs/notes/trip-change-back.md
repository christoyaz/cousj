# trip-change-back

The trip-change sheet (M32) says so when the driver moved the trip and moved it back before the passenger looked.

## CHANGELOG

### Fixed

- B36: when the driver changes the trip and then changes it back before a passenger reads it, the "changed the trip" sheet now says "The trip is back to the times you agreed." instead of "The driver changed other details of the trip."

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): isBackToAgreed and one sentence on the change sheet M32. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                             | Recorded in full                 |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (the coordinator's ask, 24 Dec): the sheet shows "The trip is back to the times you agreed." only when the merged change has no field left, which the server (migration 20261222740000) leaves for a change in which every field ended where it began; one field still changed, a time, the seats or the note, keeps the old text. | docs/design/05-mobile-app.md M32 |
