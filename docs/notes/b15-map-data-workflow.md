# b15-map-data-workflow

The monthly workflow that builds the map files off the host and sends them over the deploy key (B15, RD part 2).

## CHANGELOG

### Added

- B15: the `map-data` workflow builds the map files on a GitHub runner on the 3rd of each month (or on demand from
  `main`) and sends them to the staging host with `deploy.sh mapdata`. The job that runs the tiles tool holds no
  secret; the job that holds the staging key runs no repository code and sends only the tar the first job made, after
  checking its digest.

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Fri 18 Dec 2026 | B15  | Cloud thread (Claude Sonnet): the `map-data` workflow, its tests and runbook. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full     |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Fri 18 Dec 2026 | B15 | Decided by Claude (technical): the map-data workflow has two jobs, so the staging key never sits beside repository code. The artifact is fetched with the run's own token through `gh api` (no download action in the keyed job), and its SHA-256 must equal the one the build job reported. Setting `map.tiles_url` stays a console change. Size: 671 hand-written lines (466 of them tests that run the steps for real), over the 600 guide: kept as one PR for now because the build and send halves are meaningless apart and no seam leaves each part green; loosening the cap is the student's call, asked on 18 Dec. | ADR 0016 (amendment) |
