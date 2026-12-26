# b101-load-steps-cli

B101, part 2f-3c: the command line of the stepped first-search tool on our staging host (Christo, 24 and 25 Dec 2026), on the run of the part before. Christo's rule that the token file is deleted when the run is over is built in: after a good run, a stopped run or a thrown request, and also when a stop signal or a closed output pipe ends the tool. The runbook and the evidence follow in the last part; nothing runs on staging, and the run waits for Christo's word on the quiet moment.

## CHANGELOG

### Added

- B101: `node tools/load/search-steps.ts` runs the stepped first search on our staging API and deletes the token file when it is over, also on a stop signal or a closed output pipe (a symbolic link is refused, a failed delete is loud and exits 1).

## AI-USAGE

| Date       | Step | What was done                                                                                                                                                                       |
| ---------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | B101 | Command line of the stepped staging search tool with the token-file deletion, stop-signal and closed-pipe handling, tests first with mutants and real-process tests; Opus critique. |
