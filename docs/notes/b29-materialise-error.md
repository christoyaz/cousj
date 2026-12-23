# b29-materialise-error

The hourly series run survives many failing series (B29).

## CHANGELOG

### Fixed

- B29: many failing weekly series no longer undo the whole hourly run; the job names the first 20 and counts the rest.

## AI-USAGE

| Date            | Step | What was done                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): failing test with 30 series, then the capped `job_runs.error` text. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                           | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B29 | Decided by Claude: `materialise-series` writes its first 20 failures whole, then "+N more", not a cut at 1000 characters (a half uuid can read as a phone number). | 03 §3.2          |
