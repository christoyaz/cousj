# b70-seat-price

The price of one seat in extra X3 (B70 part 1, database only): the formula with its golden cases and the rush-hour rule. Nothing calls them yet and `features.pricing` stays off.

Still to come in B70, now that the car tables (B57) are on `main`: the trip and booking columns of design 02 marked X3, `private.seat_price(trip, passengers)`, and the wiring into publish, edit, request, invite, accept, renewal, the late-cancel fee and settlement, with L1 to L6 and PT-PRICE-01 to 03.

Review findings deferred to part 2: L1 (settlement must price by the booking's row ids) and L5 (the ceiling figures of the audit copy, 04 §7.4, are not returned yet).

## CHANGELOG

### Added

- B70: the server can work out a seat's cost share from the approved energy prices: the driver pays a part, the minimum is US$1.00, amounts round down to US$0.05, and a trip never collects more than its full cost. It is not shown yet.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B70  | Cloud thread (Claude Opus): the seat price formula and the rush-hour rule, tests first.          |
| Thu 24 Dec 2026 | B70  | Cloud thread (Claude Sonnet): review fixes (free trip, no car, freeze, edge tests), tests first. |
| Sat 26 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): part 1 taken onto its own branch from main.                    |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): B70 is cut in two. Part 1 is the computation, `private.seat_price_for`, which takes the distance and the car's figure from its caller; the design's `private.seat_price(trip, passengers)`, the X3 columns and the wiring wait for the car tables of B57, which are not on this branch. No column is added before something writes it.                                                                     | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): only an `approved` price row that is decided and in force prices a trip, with one exception: a frozen fuel price keeps pricing after a newer table supersedes it (04 §7.4, 08 PR-3). A waiting or refused row never prices, frozen or not. This corrects the earlier test that made seats free under a freeze.                                                                                             | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical), for part 2 (review finding L1, deferred): settlement must price by the row ids named on the booking, which stay usable after a newer table supersedes them. New requests read only the approved row, or the frozen one.                                                                                                                                                                                    | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): an old price does not expire. The last approved table stays in force and the console's badge says it is old, as 04 §7.7.1 step 8 and §7.9 have it.                                                                                                                                                                                                                                                         | 04 §7.7.1        |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): a free trip returns 0 before any car check. A missing exchange rate, distance, rules version or consumption figure (`no_vehicle`) makes the seat free, with its own reason in `breakdown.unavailable`. A wrong argument (no paid seat, two consumption figures, a lowered price without its cap, a negative distance, cap or duration) is `invalid_input`. An unknown review state applies the review cap. | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): rush hour uses `private.is_holiday`, so a closure of the trip's own campus also lifts the factor (the lower price), and the end of the drive is the estimate every arrival uses (`private.eta_leg_end`), so a long drive is cut in slices. A window holds its start and not its end.                                                                                                                       | 04 §7.1          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): the fuel grade is `pricing_settings.fuel_grade_default` for every car (95 octane, PLAN PX6), not the car's own.                                                                                                                                                                                                                                                                                            | 04 §7.1, §7.2    |

## steps-status

```yaml
steps:
  B70:
    status: in-progress
    notes: 'part 1 the computation; the trip, the bookings and the wiring wait for B57'
```
