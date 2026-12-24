# b21-android-two-parts

B21: the full core run of 24 Dec (51538003716) left two flows unrun at its 80 minutes, and the dev client's floating button sat over the chat's menu button, so `safety/report-block` opened the developer menu.

Every map in that run's pictures said "Map unavailable": the local stack has no tile server and `map.tiles_url` is empty, and the app never falls back by itself. The run now sets `map.tiles_source` to `openfreemap` after each reset (the runner asks OpenFreeMap for tiles of the fictitious places; with no such network the maps stay unavailable). The artifact also keeps `gateway.log`: time, method, path and status of the API's requests, nothing else.

## CHANGELOG

### Fixed

- B21: the Android flows run in two parts side by side, and their build has no floating developer button.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Android run split in two, the floating button off in its build. Not yet run. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                               | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude (asked for by the student): two jobs from one matrix, flows dealt out in turn; no wait or limit changes. A run now takes two runners instead of one. | 09 §5.6          |
