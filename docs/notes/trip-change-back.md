# trip-change-back

The trip-change sheet (M32) says so when the driver moved the trip and moved it back before the passenger looked.

## CHANGELOG

### Fixed

- B36: when the driver changes the trip and then changes it back before a passenger reads it, the "changed the trip" sheet now says "The driver changed the trip, then changed it back." instead of "The driver changed other details of the trip.", and on a trip to the campus it shows the current pickup time.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): isBackToAgreed and one sentence on the change sheet M32. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full                 |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (the coordinator's ask, 24 Dec): the sheet shows "The driver changed the trip, then changed it back." only when the merged change has no field left (migration 20261222740000), and keeps the pickup row on a trip to the campus: every edit re-times the pickups and the change has no old pickup, so the sheet does not claim the times are as agreed. | docs/design/05-mobile-app.md M32 |
