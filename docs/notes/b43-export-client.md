# b43-export-client

B43 part 4a (DS-11): the data export's client side: the schemas that read its two answers and the api-client calls M60 will use. The M60 screen is part 4b.

## CHANGELOG

### Added

- B43: `@cousj/schemas` reads get_data_export() and the export-my-data function's answer (a ready file with an https link, or a failed one); `@cousj/api-client` has `getDataExport`, `requestDataExport` and `signDataExport`.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the export's schemas and api-client calls, with their tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Recorded in full                |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Tue 22 Dec 2026 | B43 | Decided by Claude (easy to undo): the export-my-data function answers its refusals as `{code, detail}`; the api-client reads that as the RPC error it stands for (`rate_limited` with `retry_after_s`, `invalid_state`, `not_found`, `account_inactive`), a filter's page or JSON as `edge_blocked`, and any other body (a 502 `upstream_error`, a 401) as `unknown`, after which the screen reads get_data_export() before it asks again. A link must be https, already in canonical form (WHATWG parsing leaves it unchanged), without credentials, of the exports bucket's signing path and at most 2,048 characters, or it is refused, and an answer for another export than the one asked for is `unknown`. A local stack's http link is refused too (the function allows http only for a local run; M60 on a local stack needs https or a later exception). | docs/notes/b43-export-client.md |
