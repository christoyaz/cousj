# b95-stats-seed

B95 (X7): a test asks `admin_stats` over the demo seed, as the demo admin with a second factor, and compares the
members, trips, seats and requests with a count of the rows. The Stats page's browser test (a stand-in server) is
`apps/console/e2e/stats.spec.ts` (note b71-console-e2e). The flag stays off outside the test.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B95  | Cloud thread (Claude Sonnet): the statistics checked against the demo seed. |
