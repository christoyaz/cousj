# b101-load-runner-options

B101, part 2b-i: the runner's options for the signed-in scenario (design 09 §4.13). `node tools/load/run.ts` takes `--scenario public|signed-in`, `--tokens <file>` (the token file of part 2a-ii: outside the repository, a plain path with no colon or control character, a regular file, mounted read-only; k6 runs as the caller's uid and gid to read it) and, for the signed-in scenario on the staging profile, `--minutes 1..5` (it only shortens the 5-minute run). `COUSJ_LOAD_CA_FILE` adds a certificate authority file to the container for a network with its own (verification stays on). Staging accepts only the staging profile, our `api.` origin and, of the two scenarios, either one with at most 20 members, as before; the size Christo allowed (20 virtual users, 5 minutes) is not enlarged. The k6 script `signed-in.js` and the Realtime and live options follow in the next parts; no run against staging is made by this part.

## CHANGELOG

### Added

- B101: the load runner knows the signed-in scenario and its token file, a shorter staging run (`--minutes`) and a CA file for networks with their own; staging accepts only the staging profile and our own API origin.

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the runner's signed-in options, merged by hand with the runner's Docker call rules. |
