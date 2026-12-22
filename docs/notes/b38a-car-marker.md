# b38a-car-marker

The driver's live car as a layer of the route map, and a guard in the passenger's watcher (B38a; demo scene DS-07). Part 2a of 2b: the marker and the guard; part 2b (the hook, the shared watcher and the trip-day screen) follows.

Notes as built:

- `RouteMap` takes `car` (`{ at, stale }`, `map/car-layers.ts`): a circle layer `cousj-driver-live` (07 §6.4's name) in its own source, mounted only when there is a car and last in the order, so it draws above the route, the markers and the area badges (a source that first mounts after it would draw above it): navy `map.liveCarBody`, grey `map.stale` when stale, the white ring every marker carries. The 28 x 40 dp top-down car of 07 §5.3 that turns with `hdg` is not drawn yet: this is an interim 20 dp dot, no new image (a later part adds the marker image). The frame never follows the car. A point off the map is refused, never drawn somewhere wrong. The caller passes a memoized object.
- A guard on the passenger's watcher: Realtime's SQL `send()` adds the message's own uuid `id` to the broadcasts the database sends (#587), while a driver's `pos` is a client broadcast forwarded as sent (read from the Realtime source, not seen on a stack), so none is expected. The strict `pos` parser (also the driver's send rule) takes no `id`, so a server that did add one would silence every car; the watcher takes off that one key, only when it is a uuid, and any other extra key still refuses the message.
- The new int case in `tools/realtime/user-topic.int.test.ts` (the app's own watcher against the real stack) was NOT run in the cloud: the Keycloak image's CDN host (`cdn01.quay.io`) is refused there. CI's integration job runs it; it proves the strict parser takes what the server really forwards. The unit tests of the guard were run red then green.

## CHANGELOG

### Added

- B38a: the route map can draw the driver's live car (navy dot, grey when its last position is old).

### Changed

- B38a: the passenger's watcher takes a message id off a received position before its strict check (a guard).

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the car layer of the route map and a guard in the watcher. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                           | Recorded in full                        |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Tue 22 Dec 2026 | B38a | Decided by Claude: the passenger's watcher takes off a message id (uuid only) before the strict `pos` parse, as a guard; the strict parser, which is the driver's send rule, is not loosened.                      | `packages/api-client/src/live-watch.ts` |
| Tue 22 Dec 2026 | B38a | Decided by Claude: until the car's marker image exists, the live car is drawn as a 20 dp navy dot (grey when stale) with the white ring; design 07 §5.3's 28 x 40 top-down car turning with `hdg` is a later part. | `apps/mobile/src/map/car-layers.ts`     |
