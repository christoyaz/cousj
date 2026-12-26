# b101-load-steps-plan

B101, part 2f-3a: the plan and the arguments of the stepped first-search run on our staging host (5, 10, 20 members at once, then the same 20 again; Christo, 24 and 25 Dec 2026). The run itself, its output and the deleting of the token file follow in the next part; nothing runs on staging.

## CHANGELOG

### Added

- B101: `tools/load/search-steps.ts` plans the stepped search run and refuses everything outside Christo's limits: the go flag, our staging API compared whole, the backup and nightly windows including the run's end, a token file inside the repository, and anything but 20 different invented demo members (never staff).

## AI-USAGE

| Date       | Step | What was done                                                                                                                       |
| ---------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | B101 | Plan and arguments of the stepped staging search run, ported from the old combined branch, tests first with mutants; Opus critique. |
