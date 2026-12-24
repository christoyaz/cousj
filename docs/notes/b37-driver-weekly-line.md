# b37-driver-weekly-line

The driver is told a request is weekly before answering it (B37, 05 M29). It reads only what `get_ride_request`
already answers, so it lands before the database part that lets a passenger ask for a weekly seat.

## CHANGELOG

### Added

- B37: the driver's request page says when a request asks for every week, and keeps it open to decline if the weekly
  trip is gone.

## AI-USAGE

| Date            | Step | What was done                                              |
| --------------- | ---- | ---------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the driver's weekly warning. |

## decisions-log

| Date            | Id         | Decision                                                                                                                                             | Recorded in full |
| --------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B37-DRIVER | The driver's weekly line ships alone and before the asking part, so no driver can accept a weekly seat from a screen that shows an ordinary request. | this row         |
