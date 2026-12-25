# b13a-wake-smoke

The smoke test asks whether the database can call its functions (B13a).

## CHANGELOG

### Added

- B13a: a deploy fails its smoke test, and rolls back, when the database cannot queue a call to its functions. On a host already set up, deploy the release that repairs that right first: the check passes only once the installed `deploy.sh` is that one.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B13a | Cloud thread (Claude Sonnet): a smoke check run as `postgres` in a rolled-back transaction. |
