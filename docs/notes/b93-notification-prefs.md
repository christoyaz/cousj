# b93-notification-prefs

B93, database part (X7): per-type notification settings behind `features.notification_preferences`, off.

## CHANGELOG

### Added

- B93: the server stores a member's five notification switches and skips the push, never the inbox row, for a type that is off (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                                        |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B93  | Cloud thread (Claude Sonnet): notification switches, table, two calls, the muting in `private.emit`. |
| Sat 26 Dec 2026 | B93  | Cloud thread (Claude Sonnet): updated from main; the weekly "not booked" notice joins a switch.      |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                         | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B93 | Decided by Claude: the X7 steps are built in the order B93, B91, B94, B96, B90, B92, B95 instead of B90 first, since weekly bookings (B37) is still rewriting the request and accept calls that instant booking changes.                                         |                  |
| Thu 24 Dec 2026 | B93 | Decided by Claude: an X7 step's migration leaves its `features.*` row not editable (review-log X7-8 had each step make it editable), so nobody can switch a comfort on before the student approves it; the B97 gate migration makes it editable and turns it on. |                  |
| Thu 24 Dec 2026 | B93 | Decided by Claude: `booking.cancelled_by_system` (added by B39 after the design pass) belongs to "Trip changes and cancellations"; a passenger's `late_arrival.marked` too, the driver's own is never muted.                                                     |                  |
| Sat 26 Dec 2026 | B93 | Decided by Claude: `booking.renewal_skipped` (B37, added after the switches were built) belongs to "Trip changes and cancellations"; the staff notice `staff.fuel_price_failed` is never muted.                                                                  |                  |
| Sat 26 Dec 2026 | B93 | Decided by Claude: the Wallet switch of review-log X7-4 is not built now; the step that turns the wallet on (X6) adds its column, and until then `wallet.*` pushes are never muted.                                                                              |                  |

## steps-status

```yaml
steps:
  B93:
    status: in-progress
    notes: 'database part on step/b93-notification-prefs; the M65 screen is next'
```
