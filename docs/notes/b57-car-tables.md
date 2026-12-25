# b57-car-tables

Extra X1, piece 1 of B57: the car tables (database only; `features.vehicles` stays off).

## CHANGELOG

### Added

- B57: the car model list and members' cars in the database, `vehicle_id` on trips and weekly series, the cars in the
  data export, archived cars deleted after 12 months, and a deleted account's cars removed. No screen or call uses
  them yet.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B57  | Cloud thread (Claude Sonnet): `vehicle_models`, `vehicles`, their rights, matrices, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full                  |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Fri 25 Dec 2026 | B57 | Decided by Claude: X3's five `vehicles` columns are left to X3 (each is nullable or has a default). The member's export gains their cars with the plate (08 §20.10). The 12-month pseudonymisation also takes `vehicle_id` off a trip, since a car names its driver. A suspended or banned member cannot add a car (B47's insert check). Deleting a profile removes its cars first, so a car on a past ride does not hold the deletion back. | `20261225347700_b57_vehicles.sql` |

## steps-status

```yaml
steps:
  B57:
    status: in-progress
    notes: 'piece 1 (tables, rights, retention, export, deletion) built; calls, model seed and screens to follow'
```
