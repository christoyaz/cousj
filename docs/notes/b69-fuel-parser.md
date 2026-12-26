# b69-fuel-parser

The reader of IPT's weekly fuel price page (`supabase/functions/_shared/fuel-page.ts`, B69 part 4), on its own. Nothing imports it yet, and `features.pricing` stays off. The function that fetches the page, keeps a copy and calls the database, and its hourly job, follow.

To check against a real page before `features.pricing` goes on (it could not be read from the cloud session; the tests' page is synthetic, written from design 04 and research 11): exactly one heading reads "Weekly Fuel Prices DD / MM / YYYY"; then, with no text between, a table whose header, if any, is its first row and reads `Type`, `Price`, and whose rows are `UNL 95`, `UNL 98`, `Diesel` and at most `Gas (LPG)`, spelled so; each row holds one figure with commas and at most the unit `L.L.` or `LBP`; elsewhere on the page no figure of millions, no unknown entity and no other table naming a fuel; the table itself has no `rowspan`. A note outside the table that changes the unit (per 10 litres) is not read, so the unit is to be checked by eye. Real pages often differ in these; any difference gives no table, never a price.

## CHANGELOG

### Added

- B69: the reader of the official fuel price page, which gives no price when in doubt. Nothing fetches yet.

## AI-USAGE

| Date            | Step | What was done                                                                                                    |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B69  | Cloud thread (Claude Opus, then Claude Sonnet 5.6 after review): the reader of the fuel price page, tests first. |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): the reader taken onto its own branch from main; the fetch and its job wait.    |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                        | Recorded in full                          |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Sat 26 Dec 2026 | B69 | Decided by Claude (process): the fuel page reader lands before the function that uses it, since the two together are far over the size a change should be, and the reader is pure and testable. | `supabase/functions/_shared/fuel-page.ts` |
