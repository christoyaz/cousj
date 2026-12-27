## CHANGELOG

### Added

- B69: the server calls that read the cost-share rules and publish a new version of them. No page uses them yet.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B69  | Cloud thread (Claude Sonnet): wrote the database test, then the two admin calls and their records. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sun 27 Dec 2026 | B69 | Decided by Claude: the audit row of a rules change names the fields that changed, not their values, which stay in the two versions; the trail refuses three-decimal numbers as coordinates (08 §13.4). | this note        |
