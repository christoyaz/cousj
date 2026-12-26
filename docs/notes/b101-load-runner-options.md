# b101-load-runner-options

B101, part 2b-i: the runner's options for the signed-in scenario, on the local stack (design 09 §4.13). `node tools/load/run.ts` takes `--scenario public|signed-in` and `--tokens <file>` (the token file of part 2a-ii: outside the repository, a plain absolute or relative path whose resolved form has no colon or control character, a regular file, mounted read-only; k6 runs as the caller's uid and gid to read it). `COUSJ_LOAD_CA_FILE` adds a certificate authority file to the container for a network with its own (an absolute plain path to a regular file, checked before the image is pulled; verification stays on). The signed-in scenario is refused on staging in this part: the staging reads, their `--minutes` option, the runbook text and the evidence of the 24 Dec runs come in a later part, which also leaves Christo's allowance for them to confirm. The k6 script `signed-in.js` and the Realtime and live options follow in the next parts, so a signed-in run has no script to start yet; nothing here runs on its own and no run against staging is made.

## CHANGELOG

### Added

- B101: the load runner knows the signed-in scenario and its token file on the local stack, and a CA file for networks with their own.

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the runner's signed-in options, merged by hand with the runner's Docker call rules. |
