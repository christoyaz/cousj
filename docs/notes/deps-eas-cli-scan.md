# deps-eas-cli-scan

The dependency scan now reads the lockfile of the pinned `eas-cli` too.

## CHANGELOG

### Security

- CI scans `eas-cli`'s lockfile for known advisories; four more packages under it moved to fixed versions.

## AI-USAGE

| Date            | Step | What was done                                                                                          |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | deps | Cloud thread (Claude Sonnet, Opus reviewers): the second lockfile in the scan, and four npm overrides. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                         | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | deps | Decided by the PC manager (not the student): the scan also reads `eas-cli`'s lockfile, with one exception by id (GHSA-87mf-gv2c-c62c, `ts-deepmerge`, until 22 Jan 2027), looked at again in the next dependency pass. Nothing else is loosened. | ADR 0029         |
