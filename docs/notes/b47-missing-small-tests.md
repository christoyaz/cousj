# b47-missing-small-tests

The small tests the step check of 24 Dec found missing (B19, B44, B45, B47, B36, B38). No product code changes, except that `pnpm e2e:android` gains `--sweep`.

## CHANGELOG

### Added

- B47: `pnpm e2e:android -- --sweep --campuses <codes>` runs find-01 once per campus (the gate's campus sweep). Not yet run on a device; it needs a findable trip for each campus, and `SEARCH_DAY`, `SEARCH_HOUR` and `DRIVER_NAME` are shared by every run, so one driver per campus needs a name pattern or one command per campus.

## AI-USAGE

| Date            | Step | What was done                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B47  | Cloud thread (Claude Sonnet, Opus reviewer): boundary, gates, settings, sign-out and sweep tests. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                   | Recorded in full |
| --------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B19-T1 | The browser sign-out test uses a stand-in identity provider page. Keycloak's own page cannot be used locally: the console takes only an https end-session address, and relaxing that is not a test change. | this note        |
