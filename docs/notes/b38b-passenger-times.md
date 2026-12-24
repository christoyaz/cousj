# b38b-passenger-times

B38b: on the passenger's trip day, the pickup range follows the driver's live time for their stop, and the status
line says "Running late" once the live campus time passes the promise (04 §5.6.1). Not tried on a phone.

## CHANGELOG

### Added

- B38b: a booked passenger's pickup range moves live on the trip day, with "Running late · at CST about 08:01".

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B38b | Cloud thread (Claude Sonnet): the live pickup range and the late line on M36. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                            | Source    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Wed 23 Dec 2026 | B38b | Decided by Claude (technical): live times count from when the message arrived on the passenger's phone. "Running late" compares to the whole minute. The live range shows on the trip day (M36); the trip page, Home and search results keep planned times for now. | 04 §5.6.1 |
