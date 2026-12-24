## CHANGELOG

### Added

- B23: the demo seed now has 51 reference places (30 new public places in Kesrouan, the Metn, Beirut, Baabda and around Tripoli, Koura, Saida and Zahlé), and `golden/routes.json` holds the three golden routes of the design plus one snapshot route for each of the nine campuses. Only the Kaslik exit distance (20.3 km) is written; the other distances are filled in when the route graph first answers them.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B23  | Added the reference places and the golden routes file with its generator, test first (red: no places file, no routes file). The route graph and the pinned routes wait for it. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Ref                                                                         |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B23 | Decided by Claude (technical). The place points are read from the OpenStreetMap place layer of the OpenFreeMap tiles (ODbL-1.0, attribution in `supabase/seed/demo-places.json`), because the Geofabrik download was refused from this session. Sodeco has no place node, so Gemmayzeh stands in. A snapshot route starts at the nearest seed place at least 2 km away; the golden Kaslik route keeps the design's own start point, since the 20.3 km was measured from it. | `supabase/seed/demo-places.json`, `tools/golden/routes.ts`, design 02 §14.4 |
