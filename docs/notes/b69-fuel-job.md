# b69-fuel-job

The Edge Function `fuel-price-fetch` (design 04 §7.7.1; B69 part 4), which reads IPT's weekly fuel price page with the reader of `_shared/fuel-page.ts`, keeps a copy in `fuel-snapshots` and calls `svc.ingest_fuel_price` or `svc.fuel_fetch_failed`, and its hourly job. `features.pricing` stays off, and while it is off the job wakes nothing.

Before `features.pricing` goes on: a real IPT page is read against the reader (`b69-fuel-parser`), and the page must answer a plain GET with 200, `text/html`, no redirect and under 2 MB.

Known limits: there is no alert if the function never reports at all (the job's call fails before it can say so); a large jump in one grade that passes the hard checks applies with no alert; the first table of a grade has no lower date bound and the « backfill » note of 04 §7.7.1 is not written.

For the student: the contact address of the User-Agent (04 §7.7.1 step 1). None is sent until it is given.

Still to come in B69: the first fuel table, from a page really read; the snapshots' 13-month retention; the admin calls; the console page C12.

## CHANGELOG

### Added

- B69: the hourly reader of the official fuel price page, which stays asleep while pricing is off.

## AI-USAGE

| Date            | Step | What was done                                                                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus, then Claude Sonnet 5.6 after review): the fetch of the fuel price page and its job, tests first.  |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): the fetch and its job taken onto their own branch from main, on the reader already landed. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                            | Recorded in full                                            |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): the hourly job itself checks the hours (07:00 to 22:00 in Beirut) and `features.pricing`, so no call is made for nothing. A run with nothing to do writes a run without an error, or ops-health would call the job stale each night. | `supabase/migrations/20261225349200_b69_fuel_price_job.sql` |
