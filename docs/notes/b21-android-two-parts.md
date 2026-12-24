# b21-android-two-parts

B21: the full core run of 24 Dec (51538003716) left two flows unrun at its 80 minutes, and the dev client's floating button sat over the chat's menu button, so `safety/report-block` opened the developer menu.

Every map in that run's pictures said "Map unavailable": the runner has no tile server, by design, and the app never falls back by itself. The run now serves a tiny map of its own (`tools/ci/test-map.ts`: one empty tile, so the map loads and takes taps; nothing downloaded) and points the local database at it after each reset; a flow tagged `nomap` is left without it. That MapLibre draws it is only proven by the next run. The artifact also keeps `gateway.log`: time, method, path and status of the API's requests, nothing else.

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
