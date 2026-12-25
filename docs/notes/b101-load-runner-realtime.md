# b101-load-runner-realtime

B101, part 2b-ii: the runner's options for the Realtime and live-location scenarios, on the local stack only (design 09 §4.13). `--scenario realtime` takes `--connections <n>` (a whole number from 1 to 2,000, the design 01 §15.1 peak; 50 by default for smoke and staging, 500 for peak) and runs `realtime.js`; `--scenario live` takes `--live <file>` (the sessions file the live setup writes, outside the repository, a plain path to a regular file, mounted read-only) and `--rate <n>` (driver positions a second, 1 to 1,000; 10 by default, 40 at the peak) and runs `live.js`. Both also need `--tokens`. Numbers are read as typed (no `1e3`, `0x10`, sign or space), and a flag given to a scenario that does not use it is refused. Neither scenario runs on staging. The two k6 scripts and the live setup tool come in later parts, so a Realtime or live run has no script to start yet; nothing here runs on its own and no run against staging is made.

## CHANGELOG

### Added

- B101: the load runner knows the Realtime and live-location scenarios and their size options, on the local stack.

## AI-USAGE

| Date            | Step | What was done                                                                                        |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the runner's Realtime and live options, rebuilt on the signed-in part. |
