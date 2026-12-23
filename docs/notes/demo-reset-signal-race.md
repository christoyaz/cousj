# demo-reset-signal-race

The demo-reset signal tests no longer hang (23 Dec 2026).

Notes as built:

- Seen: "SIGINT in the transaction: services started, no work folder" (`tools/checks/demo-reset-script.test.ts`) timed out at 60 s in merge-queue run 51401246118 and ejected #703, a docs-only change.
- Cause, reproduced: the stub `docker` was a bash that waited on `sleep 120` as its stand-in for a slow psql, and the test signalled as soon as the stub's first log line appeared. A SIGINT that lands just as the `sleep` child starts can be dropped by that bash, so the group's signal killed nothing and the run waited out the sleep. A probe on the unfixed stub, signalling 0 to 5 ms after the line, hung 3 times in the first 25 signals of one run; in every hang the script, the stub and `sleep 120` were all alive.
- `demo-reset.sh` is not at fault: in a second probe run, killing only the `sleep` of a hung run let the script exit 143 with "interrupted" and the services started, so the script had kept the signal and ran its trap once its command ended. On the host that command is `docker compose exec` (the docker CLI and its compose plugin, which handle the signal), not a bash waiting on a child. It was not tried against a real Docker.
- Fix (test only): a slow psql is now one process (the stub `exec`s a small Node script, as it already does for `up`), which logs `docker PSQL-RUNNING` once it runs; the signal tests wait for that line. After it, 300 signals in a row ended with exit 143 and no hang. No assertion, limit or skip changed.
- Repeated runs (4-core cloud VM, SIGINT 0 to 5 ms after the stub's line, a run that has not ended in 15 s counts as hung). Idle: before 12 of 200 hung, after 0 of 300. With 8 busy loops running: before 11 of 200 hung, after 0 of 300. The whole test file (41 tests) passed 10 times out of 10 under the same load.

## CHANGELOG

### Fixed

- ci: the demo-reset signal tests no longer hang, and no longer eject pull requests from the merge queue.

## AI-USAGE

| Date            | Step | What was done                                                                                            |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B23  | Cloud thread (Claude Sonnet): reproduced the hang of a demo-reset signal test and fixed the stub's race. |
