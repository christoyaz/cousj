# maestro-flows-part-1

DS-12 and every scene's fallback video: the first four Maestro flows of design 05 §19.2 (`auth-01`, `home-01`, `pin-01`, `map-01`).

## CHANGELOG

### Added

- B21: the Maestro flows `auth-01`, `home-01`, `pin-01` and `map-01` with their shared sub-flows (`e2e/maestro/common`) and a workspace `config.yaml` that lists the sub-folders. They are written from the screens on main and have not run on a device.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the first four Maestro phone flows and the docs line about them. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full        |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Tue 22 Dec 2026 | B21 | Decided by Claude: the flows live at the paths of 05 §19.2 and carry `[<suite>, core, scene:<id>]`; `e2e/maestro/config.yaml` lists the sub-folders (not `common/`) so a suite finds them; sign-in is a sub-flow that takes the persona's password from the environment (`-e PERSONA_PASSWORD` or `MAESTRO_PERSONA_PASSWORD`), never from a file; `home-01` does not tap a map marker (no node to select) and `home-01` and `pin-01` place the point by a tap on the map, because the seed holds no common spots (`places` rows: a seed gap for DS-11 and the pin picker) and `map-01` covers M17, M28 and M36 only, because M23 and M26 draw no three-height sheet on main. All four are UNVERIFIED until a phone or emulator run. | e2e/maestro/config.yaml |
