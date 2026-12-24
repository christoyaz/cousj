# b21-maestro-live-privacy-flows

Five more Maestro flows from design 05 §19.2: `priv-01`, `link-01`, `off-01`, `onb-01` and `day-03`.

## CHANGELOG

### Added

- B21: the Maestro flows `priv-01` (find and request with location denied), `link-01` (bad and foreign links), `off-01` (a chat message queued offline, then delivered), `onb-01` (the driver attestation inside publish, then the live-location consent) and `day-03` (ride status before and after Start trip), and their folders in the workspace `config.yaml`. They are written from the code and have not run on a device.

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro phone flows priv-01, link-01, off-01, onb-01, day-03 and the docs line. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full        |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude: the five flows assert what the app does today and name the gaps in their headers instead of expecting the design: no check of the offline notice or of disabled actions (`off-01` covers chat only; it and `priv-01` stay out of the `core` suite, which the Android lane cannot give what they need), M08 opens at Publish and needs a second tap (`onb-01`), foreign trip and request links show their own closed screens, not M68 (`link-01`), and no check of a moving range, no forced "Running late" and no "Sharing ended" (`day-03`). All are UNVERIFIED until a device run. | e2e/maestro/config.yaml |
