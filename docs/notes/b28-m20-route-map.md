# b28-m20-route-map

B28: M20, the publish review, draws the route on its small map (05 M20). Not seen on a device; two points for the next phone session: (1) on Android the map's rounded corners may not clip, since the map is a SurfaceView that can ignore the parent's rounded `overflow: hidden`; (2) a drag that starts on the small map pans the map instead of scrolling the page, which matters only when the facts overflow (small phone, large font).

## CHANGELOG

### Added

- B28: the publish review (M20) shows a small map of the quoted route, with the driver's start on a trip to the campus and the campus, before any passenger. It stays out while the route or the campus point is not known, and the page still publishes.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B28  | Cloud thread (Claude Sonnet): M20's route map from the quote, the campus point, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full                                |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Wed 23 Dec 2026 | B28 | Decided by Claude: M20's map shows only when the quote has a route that decodes and the campus point is read (no map of two dots); while Publish asks a new quote the last route stays up; no stop is drawn (no passenger yet); it frames once per route (keyed by the route); the campus point comes from the same read as Home's map (`useCampusPoints`), not a new query. | apps/mobile/src/features/publish/publish-map.ts |
