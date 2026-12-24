# b69-fuel-fetch

The fuel price ingest of extra X3 (B69 part 3, database only): `svc.ingest_fuel_price` and `svc.fuel_fetch_failed`, the alert `staff.fuel_price_failed` and two audit actions. Nothing calls them yet and `features.pricing` stays off.

Still to come in B69: the Edge Function `fuel-price-fetch` (the page reader, its limits, the snapshot in `fuel-snapshots`) with its hourly job, which must not wake while `features.pricing` is off; the first fuel table, from a page really read; the snapshots' 13-month retention; the admin calls; the console page C12.

## CHANGELOG

### Added

- B69: a fuel price read from the official table applies by itself when it passes the checks; a wrong one is refused, the last price stays, and the admins are told.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus): the fuel price ingest and its failure alert, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full                                                    |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): a fuel table is approved or refused whole. A refused one is stored as rejected rows only when they fit: a value outside the CHECK of 02 has no row, and a table dated in the future has none either, since `unique (grade, effective_on, source)` would keep the right price out on its day. The audit row holds the refused values, so nothing is lost and no column is added. | 04 §7.7.1; `supabase/migrations/20261223750000_b69_fuel_ingest.sql` |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): the page changing a value for a date already decided is refused (`date_decided`) and the admins are alerted; the correction is an admin entry, whose source `admin` has its own place under the unique key. A table that left no row can be corrected by the page itself the same day.                                                                                          | 04 §7.7.1                                                           |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): only the IPT page is read. 04 also named the Ministry's table as a cross-check, but 08 PR-8 allows the IPT host only, the Ministry's table runs weeks late, and S0-139 removed the approval it served. Each row says `single_source`.                                                                                                                                           | 04 §7.7.1; 08 PR-3, PR-8                                            |

## steps-status

```yaml
steps:
  B69:
    status: in-progress
```
