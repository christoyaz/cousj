# b40-job-runs-test

Four database tests lock `private.job_runs` before they read the newest row, so pg_cron cannot slip one in between.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B40  | Claude Sonnet: a lock in four DB tests so a scheduled job cannot slip a row in. |
