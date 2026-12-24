# b02a-db-job-split

The database job of pr-checks.yml is two jobs that run side by side, so that a pull request lands sooner.

## CHANGELOG

### Changed

- CI: the database checks run as two jobs side by side, `db` and `integration`, both required by `ci-ok`.
- CI: the system packages Playwright installs are cached, so a slow package mirror does not slow the `db` job.

## AI-USAGE

| Date            | Step | What was done                                                                                                         |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B02a | Cloud thread (Claude Sonnet): measured the database job and split it in two, with tests that pin what each half runs. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                     |     |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B02a | The student asked for faster landing. Decided by Claude: two jobs, not three. `integration` runs `int:test` and then the canary, as before, so the canary's pgTAP run still sees a database the suite wrote to; `db` keeps the rest, `idp:test` included, with its own Keycloak. Each job starts its own stack. The claim and sign-in tests, lint, splinter and the console run now see a database the integration suite has not written to. |     |
