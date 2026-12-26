## CHANGELOG

### Fixed

- B15: after loading the demo data, a pin at the demo's Zouk Mosbeh point is named Zouk Mosbeh again, not after the next town.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B15  | Claude Code (Sonnet), Opus reviews on the PR: demo town names kept, with their test |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B15 | Decided by Claude (technical): loading the demo data moves the Zouk Mosbeh place from its OpenStreetMap node back to the demo's point; production keeps the node. The demo's trips and pins and the demo script stay. | 02 §14           |
