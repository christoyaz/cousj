# b15-semgrep-edge-fetch

The custom Semgrep rule `edge-fetch-safe` of design 08 §15.5.

## CHANGELOG

### Added

- B15: CI refuses an Edge Function that calls `fetch` itself instead of `safeFetch`.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B15  | Cloud thread (Claude Sonnet): the Semgrep rule against a raw fetch, with its planted cases. |
