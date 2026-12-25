# b69-price-settings

The price rules of extra X3 (B69 part 2, database only): `pricing_settings` with version 1, and the private bucket `fuel-snapshots`. Nothing reads them yet and `features.pricing` stays off.

Security (design 08 §23, X3 row; §11): this part serves PR-5 in the database (a setting is a numbered version with a reason, no version can be changed or deleted, no API role can write, and no member reads the full cost behind the legal ceiling, the author or the reason) and makes the private bucket where PR-3's fetched pages will be kept. The publish call that writes a version, and the cap inside `seat_price` (PR-6), come later; T-PRC and PT-PRICE are not claimed.

Still to come in B69: the IPT reader with `svc.ingest_fuel_price` and the first fuel table; the admin calls; the console page C12; the 13-month retention of `fuel-snapshots` (design 01 §11), which no purge job enforces yet.

For the publish call: no CHECK covers the frozen fuel price or the start date, so it must check that `frozen_fuel_price_id` is approved and its grade matches `fuel_grade_default`, and that `effective_from` is finite and not backdated.

## CHANGELOG

### Added

- B69: the rules behind the cost share (the driver's part, the minimum, the rounding, rush hour) are stored as numbered versions that are never changed, and a private store waits for the fuel price pages.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus): the versioned price rules and the snapshot bucket, tests first.           |
| Fri 25 Dec 2026 | B69  | Cloud thread (Claude Sonnet): review fixes, merged main, renumbered the migration, re-ran the checks. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                           | Recorded in full                                              |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): version 1's `peak_region` is the Greater Beirut rectangle of 04 §7.1 (lng 35.44 to 35.75, lat 33.75 to 34.07), not null. 02 (DQ-8) kept null only until section 04 decided, and 04 has (OQ4-8, still open for the student and USJ). The column's default stays null.                                | 02 §6.11.6, DQ-8                                              |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): the rounding step is 1, 5 or 10 cents, as 02 §6.11.6 says; 06 §9.12 also listed 25 and is corrected. 02 and 04 own the pricing fields, and 06 is only their editor.                                                                                                                                 | 02 §6.11.6; 06 §9.12                                          |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): `pricing_settings` has its own append-only trigger instead of `private.forbid_update_delete()`, because `created_by` is set to null when the admin's account is deleted. It lets that one change through, alone; every other update, every delete (a retention job's too) and truncate are refused. | `supabase/migrations/20261225348200_b69_pricing_settings.sql` |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): a rush-hour window is `{days, start, end}`, the shape of `eta.tod_profile`, with 06 §9.12's limits in the CHECK. The columns 02 leaves without a bound must be over 0 and not NaN, since either would undo a price or its ceiling.                                                                  | 02 §6.11.6                                                    |
| Thu 24 Dec 2026 | B69 | Decided by the PC manager on the student's delegation (25 Dec 2026): members do not read who wrote a price setting or the typed reason (`pricing_settings.created_by`, `reason`); the console does. Design 02 §6.11.6 amended.                                                                                                     | `docs/design/02-data-model.md`, `security/rls-matrix.yaml`    |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): `pricing_settings.peak_region` has a CHECK: null, or not empty, valid and covered by a box around Lebanon (lng 34.9 to 36.8, lat 32.9 to 34.8). Such a row can never be changed, and a bad region would switch rush hour off or fail in the price calculation.                                      | 02 §6.11.6                                                    |
| Fri 25 Dec 2026 | B69 | Decided by Claude: `pricing_settings` is reference data. The demo wipe keeps it, the member's data export does not read it (`created_by` is its only member column, set null with the account), and the nightly staging log scan searches for the reason of each version that still has its author.                                | `tools/seed/demo-wipe.sql`, `infra/scripts/log-scan.sh`       |

## steps-status

```yaml
steps:
  B69:
    status: in-progress
```
