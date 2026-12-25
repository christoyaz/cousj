# b101-load-paths

B101, part 2a-i: the path guard of the load tools and the bulk data scripts for local runs (design 09 §4.13). The guard keeps every file a load tool writes outside the repository (a link or a `..` cannot bring it back in); the scripts in `load/data/` run by hand on the local database container only, and each refuses an `app.env` that is not empty, `local` or `ci`, and a database that is not the 40-member demo one. The token tool that uses the guard follows in part 2a-ii; how to run the scripts is written in the runbook by part 2e.

## CHANGELOG

### Added

- B101: `tools/load/paths.ts` (a load tool's output file must live outside the repository, by real path, with mode 0600) and `load/data/` (synthetic trips, requests and a write-path pgbench script for query-plan checks on the local database).

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the load path guard and the bulk data scripts, cut from part 2a. |
