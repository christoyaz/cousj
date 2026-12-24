# b105-generated-tables

The generated RPC catalogue and data inventory tables of design 09 §9.3 (B105, B106).

## CHANGELOG

### Added

- B105: a generated RPC catalogue and data inventory in `docs/generated/`, checked by `pnpm docs:check`.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B105 | Cloud thread (Claude Sonnet): the RPC catalogue and data inventory generators, test first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B105 | Decided by Claude: the RPC catalogue is generated from `security/rpc-matrix.yaml` alone, so `docs:check` needs no database. Arguments, answers and function comments (the `pg_proc` sources of 09 §9.3) are not in it; TD chapter 6 says so. | here             |
