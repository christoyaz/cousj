# b69-fuel-entry

An admin's manual fuel price entry (database only).

## CHANGELOG

### Added

- B69: an admin can enter a fuel price when the page gives none or is wrong (database only, pricing stays off).

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): admin_enter_fuel_price, its tests and attack rows. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                     | Recorded in full           |
| --------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Sat 26 Dec 2026 | B69-1 | Decided by Claude: the manual entry runs the reader's value checks against the latest approved price of the other grades, not the reader's two date rules; one approved row per grade and date stays, an entry superseding it, so admin rows are left out of the source uniqueness. The reason is 10 to 500 characters, as every admin call. | Design 04 §7.7.1, 06 §9.12 |
