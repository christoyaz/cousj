# b80-core-switch

B80 (G-X5): the Android lane can run a whole suite with an extra switched on. The step's status is unchanged.

## CHANGELOG

### Added

- B80: `android-e2e` takes a suite such as `core+urgence`: the suite runs with `features.urgence` on in the local database before each flow.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B80  | Cloud thread (Claude Sonnet): the runner's switches for a gate's suite run, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                | Recorded in full          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Sun 27 Dec 2026 | B80 | Decided by Claude: the switches are named in the suite input (`core+urgence`), so the workflow file does not change. Without a `+` a run is as before; an unknown name, or no `--reset`, fails the run. | `tools/ci/maestro-run.ts` |
