# host-script-test-timeouts

Host script tests no longer time out on a loaded CI runner (22 Dec 2026).

Notes as built:

- Cause: the unit job went red on #641, #644, #649 and #655 with Vitest's 5 s default, in `host-mapdata.test.ts` (#641, #644, #655), and in `backup-scripts.test.ts` and the `env_lint` test of `host-scripts.test.ts` (#649), as the PR comments show. Each test starts bash, git and stub Docker processes. Run alone on an idle 4-core machine the slowest take 1.0 to 3.0 s (the `deploy.sh` whole-run and console tests, the `host-mapdata` "keeps the newest other archive" test), and one `smoke.sh` test that measures elapsed time takes 12 s; on a loaded runner that is over 5 s. No real sleep or retry runs in these tests (the scripts' waits are stubbed or set to 0, except in that one elapsed-time test), so the time is process start, and nothing can be made quicker without changing what the tests check.
- Fix: `tools/checks/host-scripts.test.ts`, `host-mapdata.test.ts` and `backup-scripts.test.ts` set `vi.setConfig({ testTimeout })` at the top (30 s, the file's `RUN_MS` where there is one), so every test of those files has it, not only the describe blocks that name it. `vi.setConfig` was checked to apply at file level (a throwaway test with a 50 ms limit failed with "timed out in 50ms"). The one `smoke.sh` test that measures elapsed time had 40 s for a run that takes 12 s idle; it has 90 s.
- Only limits grow: no assertion, wait or retry is added, and no test is skipped, removed or weakened. `demo-reset-script.test.ts` is left to the demo-reset PR.

## CHANGELOG

### Fixed

- tools: host script tests (`host-scripts`, `host-mapdata`, `backup-scripts`) get a 30 s limit each, so a loaded CI runner no longer turns the unit job red on Vitest's 5 s default.

## AI-USAGE

| Date            | Step | What was done                                                                                                       |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B16b | Cloud thread (Claude Sonnet): timed the host script tests, gave the three files a 30 s limit, no assertion changed. |
