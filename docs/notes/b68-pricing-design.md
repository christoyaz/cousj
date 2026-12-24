# b68-pricing-design

B68: the design pass for extra X3 (`docs/design/x3-pricing-impact.md`): what B69 to B73 still lack.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B68  | Cloud thread (Claude Sonnet 5.6): the X3 design pass, read against `main` and the X3 branches. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                      | Recorded in full            |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): a fetched fuel table that changes any grade by more than 20 % is held `pending` for an admin's approve or reject (S0-139's "jump beyond the bound"); passing tables apply at once.                                                                                             | x3-pricing-impact §2.1      |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): a manual fuel entry is exempt from the date checks and may be revised for one date; a settings save may keep an already frozen, since superseded, fuel row.                                                                                                                    | x3-pricing-impact §2.1      |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): seat amounts are written by triggers where one can; `publish_trip`, `update_trip`, `update_trip_series`, `create_ride_request`, `push_catalogue` and `freeze_impact` are still re-created; `create_invite` and `accept_ride_request` are not, the app reads `get_trip_prices`. | x3-pricing-impact §3.3      |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): settlement runs in plain (not deferred) triggers at arrival and when a disputed seat is resolved, on the frozen roster (one rider if it is zero); an edit lowers a lock only when a price input changed.                                                                       | x3-pricing-impact §3.3      |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): settlement prices from the rows named on the booking, not from `p_at => arrived_at` (04 §7.4); impact money uses the rows in force at arrival.                                                                                                                                 | x3-pricing-impact §3.2, §5  |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): no price row ids on `trips`, no late-cancel fee stored before X6; dropping the held-table calls, the snapshot download or the declared consumption is left to the student.                                                                                                     | x3-pricing-impact §3, §8 Q5 |
| Thu 24 Dec 2026 | B68 | Decided by Claude (technical): the app reads amounts through `get_trip_prices`, `get_trip_price_breakdown` and `preview_seat_share`, so `search_trips`, `get_trip` and `list_my_trips` are not re-created for X3.                                                                                             | x3-pricing-impact §4.1      |

## steps-status

```yaml
steps:
  B68:
    status: in-progress
    notes: "the design is written; the sign-off the card asks for is the student's"
```
