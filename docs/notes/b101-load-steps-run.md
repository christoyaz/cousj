# b101-load-steps-run

B101, part 2f-3b: the run of the stepped first-search tool on our staging host (Christo, 24 and 25 Dec 2026): one search per member in each step (5, 10, 20, then the same 20), the 1 % stop over the run so far, the quiet-window look before every step, times and counts only. This part has no command line yet: the entry point, the deleting of the token file and the stop-signal handling follow in the next part (2f-3c). Nothing runs on staging.

## CHANGELOG

### Added

- B101: the run of the stepped staging search (`runSearchSteps` in `tools/load/search-steps.ts`): one search per member per step to the search function only, no redirect followed, a stop above 1 % wrong answers over the run so far, and counts and times only in what it prints.

## AI-USAGE

| Date       | Step | What was done                                                                                                                                                 |
| ---------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | B101 | Run part of the stepped staging search tool, ported from the old combined branch with the 1 % limit pinned by tests, tests first with mutants; Opus critique. |
