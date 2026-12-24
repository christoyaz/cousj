# b70-seat-price

The price of one seat in extra X3 (B70 part 1, database only): the formula with its golden cases and the rush-hour rule. Nothing calls them yet and `features.pricing` stays off.

Still to come in B70, all after the car tables (B57) are on `main`: the trip and booking columns of design 02 marked X3, `private.seat_price(trip, passengers)`, and the wiring into publish, edit, request, invite, accept, renewal, the late-cancel fee and settlement, with L1 to L6 and PT-PRICE-01 to 03.

## CHANGELOG

### Added

- B70: the server can work out a seat's cost share from the approved energy prices: the driver pays a part, the minimum is US$1.00, amounts round down to US$0.05, and a trip never collects more than its full cost. It is not shown yet.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B70  | Cloud thread (Claude Opus): the seat price formula and the rush-hour rule, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): B70 is cut in two. Part 1 is the computation, `private.seat_price_for`, which takes the distance and the car's figure from its caller; the design's `private.seat_price(trip, passengers)`, the X3 columns and the wiring wait for the car tables of B57, which are not on this branch. No column is added before something writes it.       | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): only an `approved` price row that is decided and in force prices a trip; a superseded, refused or waiting one never does. A frozen fuel price that a new table has superseded therefore gives no price (the seat is free), not the old price and not the new one. Open before the freeze switch is built: how a freeze outlives a new table. | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical), for the later parts: a fuel row already named on a booking stays usable for that booking after a newer table supersedes it (settlement reads it by its id), and a freeze keeps the row in force when it was switched on. New requests still read only the approved row.                                                                      | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): an old price does not expire. The last approved table stays in force and the console's badge says it is old, as 04 §7.7.1 step 8 and §7.9 have it.                                                                                                                                                                                           | 04 §7.7.1        |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): a missing exchange rate, distance or rules version makes the seat free, with its own reason in `breakdown.unavailable`, as 04 §7.4 does for a missing fuel or electricity price. A wrong argument (no paid seat, two consumption figures or none, a lowered price without its cap) is `invalid_input`.                                       | 04 §7.4          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): rush hour uses `private.is_holiday`, so a closure of the trip's own campus also lifts the factor (the lower price), and the end of the drive is the estimate every arrival uses (`private.eta_leg_end`), so a long drive is cut in slices. A window holds its start and not its end.                                                         | 04 §7.1          |
| Thu 24 Dec 2026 | B70 | Decided by Claude (technical): the fuel grade is `pricing_settings.fuel_grade_default` for every car (95 octane, PLAN PX6), not the car's own.                                                                                                                                                                                                                              | 04 §7.1, §7.2    |

## steps-status

```yaml
steps:
  B70:
    status: in-progress
    notes: 'part 1 the computation; the trip, the bookings and the wiring wait for B57'
```
