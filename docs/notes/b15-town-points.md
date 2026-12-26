# b15-town-points

Three towns sit on their OpenStreetMap points on a host that held the earlier ones.

## CHANGELOG

### Fixed

- B15: Jdeideh, Mansourieh and Beit Mery were 1.1 to 1.7 km from the places they name on a host seeded before; a migration moves them.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B15  | Test first: three town points moved, in the demo data and by migration (Sonnet) |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B15 | Decided by Claude (technical), replacing what this day's reference-places row says of demo trips and staging: the demo trips pass through the new points of Jdeideh and Beit Mery. Zouk Mosbeh stays on a seeded host and in the demo data, since a seeded request on T1 is picked up there and its live quote would break the driver's promise from the node. Mansourieh's demo point stays: its node is 0.9 km from CST. Where the migration moves it, it is no longer offered as a common spot for CST (under the 1 km minimum). A point edited in the console is not moved. | 02 §14           |
