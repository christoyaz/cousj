# b38a-car-marker

The driver's live car as a layer of the route map, and a fix to the passenger's watcher (B38a; demo scene DS-07). Part 2a of 2b: the marker and the fix; part 2b (the hook, the shared watcher and the trip-day screen) follows.

Notes as built:

- `RouteMap` takes `car` (`{ at, stale }`, `map/car-layers.ts`): a circle layer in its own source, mounted only when there is a car, so it is always above the route, the markers and the areas (navy `map.liveCarBody`, grey `map.stale` when stale, the white ring every marker carries). No new image. The frame never follows the car. The car's own drawing and its turn with `hdg` come with the marker images. A point off the map is refused, never drawn somewhere wrong. The caller passes a memoized object.
- Fix found on the way: Realtime adds the message's own `id` (a uuid) to every broadcast it delivers (#587), and the strict `pos` parser (also the driver's send rule) refused every real position, so part 1's watcher would never have shown a car. The watcher now takes off that one key, only when it is a uuid; any other extra key still refuses the message.
- The new int case in `tools/realtime/user-topic.int.test.ts` (the app's own watcher against the real stack, message id and all) was NOT run in the cloud: the Keycloak image's CDN host (`cdn01.quay.io`) is refused there. CI's integration job runs it; the unit test of the id fix was run red then green.

## CHANGELOG

### Added

- B38a: the route map can draw the driver's live car (navy dot, grey when its last position is old).

### Fixed

- B38a: the passenger's watcher refused every real position, because Realtime adds a message id to the payload.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the car layer of the route map and the watcher id fix. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                       | Recorded in full                        |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Tue 22 Dec 2026 | B38a | Decided by Claude: the passenger's watcher takes off Realtime's own message id (uuid only) before the strict `pos` parse; the strict parser, which is the driver's send rule, is not loosened. | `packages/api-client/src/live-watch.ts` |
