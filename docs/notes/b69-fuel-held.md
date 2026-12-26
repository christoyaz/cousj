# b69-fuel-held

A fetched fuel table that jumps past 20 % waits for an admin; the calls behind the fuel tab (B69).

## CHANGELOG

### Added

- B69: a fuel table that moves a grade by more than 20 % is held until an admin approves or rejects it.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet): the jump hold and the list, approve and reject calls. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                      | Recorded in full       |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sat 26 Dec 2026 | B69 | Decided by Claude: an approval is refused (`stale_price`) when a price of the same date or a newer one is in use, so it never replaces an admin's correction. "Last good fetch" is a `fuel-price-read` job row written each time the page gives a table.                                      | x3-pricing-impact §2.1 |
| Sat 26 Dec 2026 | B69 | Known limit, accepted by Claude: while a table is held, a corrected page of the same date is refused as `date_decided`; the admin rejects the held table and enters the price. 08 §23 X3 (PR-3): a jump past 20 % prices nothing until an admin with MFA approves it, with a reason, audited. | x3-pricing-impact §2.1 |
