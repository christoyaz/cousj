# b40-job-runs-test

Twenty-one database tests that read `private.job_runs` lock it first, so a pg_cron run cannot add a row while they run.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B40  | Claude Sonnet: a lock in the DB tests reading job_runs, against scheduled jobs. |
