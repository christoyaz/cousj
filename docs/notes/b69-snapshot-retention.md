# b69-snapshot-retention

The saved fuel pages are removed after 13 months (B69).

## CHANGELOG

### Added

- B69: saved fuel price pages over 13 months old are removed from storage after each fetch run.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet): 13-month cleanup of the fuel page snapshots. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                   | Recorded in full       |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| Sat 26 Dec 2026 | B69 | Decided by Claude: `fuel-price-fetch` removes the old pages itself, since a SQL retention job cannot delete storage files; with `features.pricing` off it does not run and stores nothing. | x3-pricing-impact §2.3 |
