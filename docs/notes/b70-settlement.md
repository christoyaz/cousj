# b70-settlement

B70 part 2c (extra X3): the final price of each seat, set by triggers when a trip arrives or is interrupted and when
a dispute is decided afterwards. `features.pricing` stays off and no money moves.

## CHANGELOG

### Added

- When a trip ends, each seat's final price is kept, never above the amount locked for it (switched off).

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): the settlement triggers and alert, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                             | Recorded in full       |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| Sat 26 Dec 2026 | B70 | Decided by Claude (technical): `private.late_cancel_fee` is not built. Only the wallet (X6) would use it, and nothing is built that depends on X6 before the student decides it.     | x3-pricing-impact §3.3 |
| Sat 26 Dec 2026 | B70 | Decided by Claude (technical): when the trip's divisor itself cannot be set, each finished seat is alerted and left without a final price; the arrival or interruption goes through. | x3-pricing-impact §3.3 |
