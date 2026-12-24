# b105-licence-report

The generated licence report of design 09 §9.3 (B105).

## CHANGELOG

### Added

- B105: a licence report of the production npm packages, `docs/generated/licences.md`, written by `node tools/docs/licences.ts`.

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B105 | Cloud thread (Claude Sonnet): the licence report's generator, test and pages. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B105 | Decided by Claude: the licence report is a dated snapshot run by hand, outside `docs:gen` and the drift check (design 09 §3.6 and §9.3 say it is regenerated and checked), or every dependency PR would have to regenerate it. It covers production npm packages only; `images.lock` stays in TD 15's table. | This note        |
