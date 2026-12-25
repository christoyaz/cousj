# b69-price-tables

The three price tables of extra X3 (B69 part 1, database only): `fuel_prices`, `electricity_prices` and `fx_rates`, with the electricity tariff and the exchange rate seeded. Nothing reads them yet and `features.pricing` stays off.

Still to come in B69: `pricing_settings` and the `fuel-snapshots` bucket; the IPT reader with `svc.ingest_fuel_price` and the first fuel table; the admin calls; the console page C12.

## CHANGELOG

### Added

- B69: the database holds the official fuel prices, the electricity tariff and the exchange rate behind the cost share; members can read only approved ones, and a price can never be changed once it is written.

## AI-USAGE

| Date            | Step | What was done                                                       |
| --------------- | ---- | ------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus): the three X3 price tables, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                  | Recorded in full                                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Thu 24 Dec 2026 | B69 | Decided by Claude (technical): one trigger, `private.price_status_only()`, guards the three price tables and holds their status edges, so `private.check_transition`, which each step copies whole, is not copied again. A `source_url` must be https, since the console shows it as a link; a decided fuel row must have its `decided_at`, since 04 §7.4 prices with it. | `supabase/migrations/20261225360000_b69_price_tables.sql` |
| Thu 24 Dec 2026 | B69 | Decided by Claude: the fuel table of 25 Sep 2026 (04 §7.7.1 step 10) is not seeded in part 1. `raw_sha256` is the hash of the page that was read, no copy of that page is in the repository, and a made-up hash would be false evidence. It comes with the IPT reader and its saved page.                                                                                 | `supabase/migrations/20261225360000_b69_price_tables.sql` |

## steps-status

```yaml
steps:
  B69:
    status: in-progress
    notes: 'part 1: the fuel, electricity and exchange-rate tables'
```
