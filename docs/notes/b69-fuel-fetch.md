# b69-fuel-fetch

The fuel price pipeline of extra X3 (B69 parts 3 and 4). Part 3, database: `svc.ingest_fuel_price` and `svc.fuel_fetch_failed`, the alert `staff.fuel_price_failed` and two audit actions. Part 4: the Edge Function `fuel-price-fetch`, which reads IPT's page, keeps a copy in `fuel-snapshots` and calls them, and its hourly job. `features.pricing` stays off, and while it is off the job wakes nothing.

To check against a real page before `features.pricing` goes on (it could not be read from the cloud session; the tests' page is synthetic, written from design 04 and research 11): the page answers a plain GET with 200, `text/html`, no redirect and under 2 MB; exactly one heading reads "Weekly Fuel Prices DD / MM / YYYY"; then, with no text between, a table whose header, if any, is its first row and reads `Type`, `Price`, and whose rows are `UNL 95`, `UNL 98`, `Diesel` and at most `Gas (LPG)`, spelled so; each row holds one figure with commas and at most the unit `L.L.` or `LBP` (beside it or in one other cell), with no empty cell and no caption or other text; around and in it only plain elements (no `sup`, link, image, `font`, `ul` or the like), and only the harmless inline styles `parse.ts` lists; no other table on the page names a fuel, no fuel name is followed by a price elsewhere and no other dated "Weekly Fuel Prices" stands on it. Real pages often differ in these, so this is the first thing to check. Any difference is a failed fetch and an alert, never a price: the structure the tests use is synthetic, so the real page may well be refused, which is the safe failure. The real page then replaces the synthetic one.

Known limits: there is no alert if the function never reports at all (the job's call fails before it can say so), and a large jump in one grade that passes the hard checks applies with no alert.

For the student: the contact address of the User-Agent (04 §7.7.1 step 1). None is sent until it is given.

Still to come in B69: the first fuel table, from a page really read; the snapshots' 13-month retention; the admin calls; the console page C12.

## CHANGELOG

### Added

- B69: a fuel price read from the official table applies by itself when it passes the checks; a wrong one is refused, the last price stays, and the admins are told.
- B69: the hourly reader of the official fuel price page, which stays asleep while pricing is off.

## AI-USAGE

| Date            | Step | What was done                                                                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus): the fuel price ingest and its failure alert, tests first.                                                   |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus): the reader of the fuel price page and its hourly job, tests first.                                          |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): after review, the reader accepts only a listed shape, cells, elements and inline styles; tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full                                                              |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): a fuel table is approved or refused whole. A refused one is stored as rejected rows only when they fit: a value outside the CHECK of 02 has no row, and a table dated in the future has none either, since `unique (grade, effective_on, source)` would keep the right price out on its day. The audit row holds the refused values, so nothing is lost and no column is added.                                                                               | 04 §7.7.1; `supabase/migrations/20261225090000_b69_fuel_ingest.sql`           |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): the page changing a value for a date already decided is refused (`date_decided`) and the admins are alerted; the correction is an admin entry, whose source `admin` has its own place under the unique key. A table that left no row can be corrected by the page itself the same day.                                                                                                                                                                        | 04 §7.7.1                                                                     |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): only the IPT page is read. 04 also named the Ministry's table as a cross-check, but 08 PR-8 allows the IPT host only, the Ministry's table runs weeks late, and S0-139 removed the approval it served. Each row says `single_source`.                                                                                                                                                                                                                         | 04 §7.7.1; 08 PR-3, PR-8                                                      |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): the hourly job itself checks the hours (07:00 to 22:00 in Beirut) and `features.pricing`, so no call is made for nothing; 04 had the function check the hours. 03 §6's `0 4-19 * * *` gives way to 04's `0 * * * *`. A run with nothing to do writes a run without an error, or ops-health would call the job stale each night.                                                                                                                               | 04 §7.7.1; 03 §6; `supabase/migrations/20261225100000_b69_fuel_price_job.sql` |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): the reader knows one shape of the page and gives no price for any other, since no real page could be read here. A failed fetch is safe (the last price stays, the admins are told); a guessed price is not.                                                                                                                                                                                                                                                   | 04 §7.7.1; `supabase/functions/fuel-price-fetch/parse.ts`                     |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): a snapshot's folder is the date of its table, so a price row names its page (`effective_on`, `raw_sha256`). A run removes only the copy it stored itself, when nothing was written and no price row or refusal cites it (two runs may share one copy); a page that cannot be stored gives no price.                                                                                                                                                           | 04 §7.7.1; 01 §11                                                             |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical, after review): the reader refuses a page on any doubt, and lists what it accepts: the header words, the row names, one price and at most one unit cell a row, a few elements and inline styles; no text before the table or outside a cell, no rival table, price or dated title, and no HTML a browser would read otherwise. It does not see hiding by a style sheet, a class or a script. A refusal costs a failed fetch and an alert; the last price stays. | 04 §7.7.1; `supabase/functions/fuel-price-fetch/parse.ts`                     |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical, after review): `fuel_price.reject` also records the page's `raw_sha256`, so a refusal that left no price row still names its copy. The hash is left out when the same refusal is looked for, so a page whose other bytes move alerts no more often.                                                                                                                                                                                                            | 04 §7.7.1; `supabase/migrations/20261225090000_b69_fuel_ingest.sql`           |

## steps-status

```yaml
steps:
  B69:
    status: in-progress
```
