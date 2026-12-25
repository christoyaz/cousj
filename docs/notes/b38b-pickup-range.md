# b38b-pickup-range

After the driver taps Start trip, the pickup range on Home's Next ride and on the booked passenger's trip page (M26) moves with the driver's live times, as it already did on the trip day (05 §4.3 Pickup range, S0-58). Search results keep the quoted time: a member without a seat may not watch the car. No server change: Home reads the trip, as its own page does, to know which stop is the passenger's.

## CHANGELOG

### Added

- Mobile: once the driver has started the trip, the pickup range on Home and on the trip page follows the driver's live time, as on the trip day (B38b; 05 §4.3).

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B38b | Cloud thread (Claude Sonnet): the live pickup range on Home and on the trip. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                              | Recorded in full                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Fri 25 Dec 2026 | B38b | Decided by Claude (technical): while a booked ride to the campus is under way, Home also reads `get_trip` and follows `trip:<id>`, which 05 §8 listed for M26, M36 and M40 only. get_home does not say which stop is the passenger's, and a change of riders numbers the stops again, so a time taken from a stale list could be another rider's. No new server data. | `apps/mobile/src/features/home/useNextPickupAt.ts` |

## steps-status

```yaml
steps:
  B38b:
    status: in-progress
    notes: 'Live range on the trip day, Home next ride and trip page. OSRM on staging unverified.'
```
