# deps-eas-cli

Fixed versions under the pinned `eas-cli` that the Android build workflow installs.

## CHANGELOG

### Security

- Build tools: `tar`, `ws`, `node-forge` and `semver` under the pinned `eas-cli` moved to fixed versions.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | deps | Cloud thread (Claude Sonnet, Opus critic): triage of the dependency alerts and four npm overrides. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | deps | Decided by Claude (technical, easy to undo): `eas-cli` stays at 28.2.0 and four packages under it are overridden to fixed versions; `glob`, `minimatch`, `ts-deepmerge`, `uuid` and `diff` wait for an `eas-cli` release, since their fixes are majors. | ADR 0029         |
