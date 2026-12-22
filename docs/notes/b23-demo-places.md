# b23-demo-places

B23, demo scene DS-11: the demo layer loads common spots, so the pin picker's list is not empty.

## CHANGELOG

### Added

- B23: the demo seed loads 21 public common spots (junctions, squares, motorway exits) into `places`, so the pin picker (M17) lists them for every campus; loading twice adds nothing.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the demo layer's common spots, with unit and integration tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                  | Recorded in full                     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Tue 22 Dec 2026 | B23 | Decided by Claude: the demo layer's common spots are the 21 named points its trips already use (public spots, never a home or a campus gate), loaded with fixed ids and `where not exists` on id or name, never updated. The staging wipe keeps `places`, so a second reset adds nothing. The reference layer's about 50 places stay unbuilt (they need OSM coordinates). | `docs/design/02-data-model.md` §14.1 |
