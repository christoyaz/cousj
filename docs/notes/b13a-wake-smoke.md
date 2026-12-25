# b13a-wake-smoke

The smoke test asks whether the database can call its functions (B13a).

## CHANGELOG

### Added

- B13a: a deploy fails its smoke test, and rolls back, when the database cannot call its functions.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B13a | Cloud thread (Claude Sonnet): a smoke check run as `postgres` in a rolled-back transaction. |
