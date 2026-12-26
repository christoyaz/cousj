# b15-town-points

Four towns sit on their OpenStreetMap points on a host that held the earlier ones, and in the demo data.

## CHANGELOG

### Fixed

- B15: Zouk Mosbeh, Jdeideh, Mansourieh and Beit Mery were 1.1 to 1.7 km from the places they name on a host seeded before; a migration moves them.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B15  | Test first: the four town points moved, in the demo data and by migration (Sonnet) |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B15 | Decided by Claude (technical): the demo trips pass through the new points of Zouk Mosbeh, Jdeideh and Beit Mery, so a search from those common spots still finds them. Mansourieh's demo point stays: its true point is 0.9 km from CST, where the seeded request there would be refused. A point edited in the console is not moved. | 02 §14           |
