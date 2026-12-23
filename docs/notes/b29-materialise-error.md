# b29-materialise-error

Three scheduled jobs survive many failures in one run (B29).

## CHANGELOG

### Fixed

- B29: many failures no longer undo a whole run of the series, auto-close or suspension-expiry jobs; each records the first 20 and counts the rest.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): failing tests for three jobs, then the capped `job_runs.error` text. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B29 | Decided by Claude: `materialise-series`, `auto-close` and `moderation-expiry` write their first 20 failures whole, then "+N more", not a cut at 1000 characters (a half uuid can read as a phone number). | 03 §3.2          |
