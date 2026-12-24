# b68-pricing-design

B68: the design pass for extra X3 (`docs/design/x3-pricing-impact.md`): what B69 to B73 still lack.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B68  | Cloud thread (Claude Sonnet 5.6): the X3 design pass, read against `main` and the X3 branches. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                              | Recorded in full           |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): `admin_approve_fuel_price` and `admin_reject_fuel_price` are not built, since a fetched table is approved or refused whole (S0-139) and no pending row exists; the manual override is `admin_enter_fuel_price`.                                        | x3-pricing-impact §2.1     |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): the seat amounts are written by triggers on `ride_requests`, `bookings` and a deferred one on `trips`, so the request, accept, renewal and arrival functions are not re-created for them; with pricing off or an input missing the amount stored is 0. | x3-pricing-impact §3.3     |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): settlement prices from the rows named on the booking, not from `p_at => arrived_at` (04 §7.4).                                                                                                                                                         | x3-pricing-impact §3.2     |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): no declared consumption column in v1 (M47 takes no typed figure), no price row ids on `trips`, no late-cancel fee stored before X6, no snapshot download on C12.                                                                                       | x3-pricing-impact §2.2, §3 |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): the app reads amounts through `get_trip_prices`, `get_trip_price_breakdown` and `preview_seat_share`, so `search_trips`, `get_trip` and `list_my_trips` are not re-created for X3.                                                                     | x3-pricing-impact §4.1     |

## steps-status

```yaml
steps:
  B68:
    status: in-progress
    notes: "the design is written; the sign-off the card asks for is the student's"
```
