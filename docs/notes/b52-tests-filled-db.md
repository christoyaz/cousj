# b52-tests-filled-db

`pnpm db:test` passes on a database that already holds rows (the demo seed, or what the int and idp suites leave).

## CHANGELOG

### Fixed

- B52: `pnpm db:test` no longer needs a freshly reset local database. The same 15,146 tests pass after `pnpm demo:reset --target local` and after the int and idp suites.

## AI-USAGE

| Date            | Step | What was done                                                                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B52  | Cloud thread (Claude Sonnet): the database tests empty or scope past existing rows inside their own rolled-back transaction. |
