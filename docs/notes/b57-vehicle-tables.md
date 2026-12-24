# b57-vehicle-tables

Extra X1, part 1 of B57: the car tables (database only; `features.vehicles` stays off).

## CHANGELOG

### Added

- B57: the car model list and members' cars in the database, `vehicle_id` on trips and weekly series, the cars in the
  data export, and archived cars deleted after 12 months. No screen or call uses them yet.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B57  | Cloud thread (Claude Sonnet): `vehicle_models`, `vehicles`, their rights, matrices, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                 | Recorded in full                  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| Thu 24 Dec 2026 | B57 | Decided by Claude: X3's five `vehicles` columns are left to X3 (each is nullable or has a default). The member's export gains their cars with the plate (08 §20.10; PT-PRIV-01 refuses a member table it does not read). The 12-month pseudonymisation also takes `vehicle_id` off a trip, since a car names its driver. | `20261223590000_b57_vehicles.sql` |

## steps-status

```yaml
steps:
  B57:
    status: in-progress
    notes: 'part 1 (tables, rights, retention, export) built; RPCs, model seed and screens to follow'
```
