# b69-fuel-ingest

The database half of extra X3's fuel price pipeline (B69 part 3): `svc.ingest_fuel_price` and `svc.fuel_fetch_failed`, the alert `staff.fuel_price_failed` and two audit actions. Nothing calls them yet and `features.pricing` stays off. The reader (the Edge Function `fuel-price-fetch`) and its hourly job follow as part 2: the job would wake a function that is not there yet.

Design 08 §23, row X3: of PR-3 as amended, the hard checks reject, a refused value keeps the last price and alerts the admins, and each price or refusal is audited as the system; PR-1, PR-2, PR-4 to PR-7 are not touched here, PR-8 (the fetch) comes with part 2.

Known limit: a table refused as `not_newer`, `ron98_below_ron95` or `diesel_ratio` keeps rejected rows, which hold its date under `unique (grade, effective_on, source)`. A corrected page for the same date is then refused (`date_decided`, the admins are alerted, the last price stays) until an admin's entry, and the call for that entry is not built yet; until it is, only a table of a later date applies. A table refused as `price_range` or `future_date` has no row, so its corrected page applies. Likewise a wrong price that passes the checks cannot be corrected for the same date until `admin_enter_fuel_price` exists. Building that call is a condition for turning `features.pricing` on.

Not built yet, to be done with part 2: the first table of a grade has no lower date bound (`not_newer` compares only with an approved price), and the « backfill » soft note of 04 §7.7.1 is not written.

## CHANGELOG

### Added

- B69: a fetched fuel price that passes the checks applies by itself; a wrong one is refused, the last price stays, and the admins are told. Nothing fetches yet.

## AI-USAGE

| Date            | Step | What was done                                                                                                         |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus): the fuel price ingest and its failure alert, tests first.                                 |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): after review, the ingest holds its lock in test and says whether a copy is cited.   |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): the database half taken onto its own branch from main; the reader and its job wait. |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): after review, a page hash no longer stops a refusal; AC-21 amended, tests added.    |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full                                                    |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): a fuel table is approved or refused whole. A refused one is stored as rejected rows only when they fit: a value outside the CHECK of 02 has no row, and a table dated in the future has none either, since `unique (grade, effective_on, source)` would keep the right price out on its day. The audit row holds the refused values, so nothing is lost and no column is added. | 04 §7.7.1; `supabase/migrations/20261225348400_b69_fuel_ingest.sql` |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): the page changing a value for a date already decided is refused (`date_decided`) and the admins are alerted; the correction is an admin entry, whose source `admin` has its own place under the unique key. A table that left no row can be corrected by the page itself the same day.                                                                                          | 04 §7.7.1                                                           |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): only the IPT page is read. 04 also named the Ministry's table as a cross-check, but 08 PR-8 allows the IPT host only, the Ministry's table runs weeks late, and S0-139 removed the approval it served. Each row says `single_source`.                                                                                                                                           | 04 §7.7.1; 08 PR-3, PR-8                                            |
| Sat 26 Dec 2026 | B69 | Decided by Claude (process): the fuel pipeline lands in two parts, the database calls first; the hourly job and its name in `private.call_function` go with the Edge Function, so that no job ever wakes a function that is not deployed.                                                                                                                                                                      | `supabase/migrations/20261225348400_b69_fuel_ingest.sql`            |
| Sat 26 Dec 2026 | B69 | Decided by Claude (technical): the audit row keeps the page's hash in groups of 7 split by `:`, since the trail refuses a run of 8 to 15 digits as a phone number and many SHA-256 values hold one. The rule of 08 §13.4 is unchanged.                                                                                                                                                                         | 04 §7.7.1; `supabase/migrations/20261225348400_b69_fuel_ingest.sql` |
| Sat 26 Dec 2026 | B69 | Decided by Claude (security): AC-21 carries the S0-139 amendment and its residual score goes from 1/1 to 1/2, since no person checks a passing value and it cannot yet be corrected for its date.                                                                                                                                                                                                              | 08 §4.2 AC-21                                                       |
