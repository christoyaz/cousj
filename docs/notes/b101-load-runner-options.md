# b101-load-runner-options

B101, part 2b: the runner's options for the signed-in, Realtime and live scenarios. `node tools/load/run.ts` takes `--scenario public|signed-in|realtime|live`, `--tokens <file>`, `--connections <n>` (1 to 2,000), `--live <file>`, `--rate <n>` (1 to 1,000) and, for the signed-in scenario on the staging profile, `--minutes 1..5` (refused for the others, whose scripts run 5 minutes); it mounts the token file read-only, runs k6 as the caller so it can read a 0600 file, and adds a cloud session's own certificate authority (`COUSJ_LOAD_CA_FILE`) without turning verification off. The signed-in scenario may run on staging only with the staging profile; the Realtime and live scenarios never run there. The scripts these options name come in the next parts (2c and 2d); until then they fail on a missing file, not on a wrong target.

## CHANGELOG

### Added

- B101: the load runner knows the signed-in, Realtime and live scenarios and their options; staging accepts only the signed-in reads, the staging profile and our own API origin.

## AI-USAGE

| Date            | Step | What was done                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the runner's scenario and token options of part 2, cut from the load branch. |
