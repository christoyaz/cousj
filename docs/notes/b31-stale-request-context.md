# b31-stale-request-context

Issue #220: an expired pending request no longer links the two members before the next tick.

## CHANGELOG

### Fixed

- B31: a pending request or invite past its expiry no longer lets the driver and the passenger read each other's profile, or the passenger the trip row, while the tick has not closed it (#220).

## AI-USAGE

| Date            | Step | What was done                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B31  | Cloud thread (Claude Sonnet): failing pgTAP rows first, then the two helpers re-created for #220. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B31 | Decided by Claude (#220): `private.in_ride_context` branch (1) and `private.rls_trip_requester` count a pending request only while `expires_at > now()`, as the reads do. | This note        |
