# b15-semgrep-edge-fetch

The custom Semgrep rule `edge-fetch-safe` of design 08 §15.5.

## CHANGELOG

### Added

- B15: CI refuses an Edge Function that calls or passes on `fetch` itself instead of `safeFetch`; calls to the project's own API go through
  `projectFetch`, which refuses every other origin and redirects.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B15  | Cloud thread (Claude Sonnet): the Semgrep rule against a raw fetch, with its planted cases. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B15 | Decided by Claude: build the rule that the row of Wed 9 Dec listed as waiting for the student, since it only tightens a check. It also fails on `fetch` handed on as a value; calls to the project's own API go through `_shared/project-fetch.ts`, the one file left out. The other two items of that row (`packages/net` label) stay as they are. | 08 §15.5         |
