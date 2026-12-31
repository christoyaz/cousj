# b16a-console-build-reuse

A deploy no longer builds a console that has not changed, so it needs less memory (issue 1439).

## CHANGELOG

### Changed

- B16a: a deploy whose console inputs are unchanged keeps the live console instead of building it, and a refusal for lack of memory lists the five largest containers.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B16a | Claude Code (Sonnet), Opus reviews on the PR: the console build is reused when it can be |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                       | Recorded in full     |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Mon 28 Dec 2026 | B16a | Decided by Claude (technical): the live console is kept only when a record matches both the build's inputs (all of packages/, the deploy script and the limits included) and the live files; any doubt builds. | runbook staging-host |
