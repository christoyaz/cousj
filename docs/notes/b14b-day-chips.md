# b14b-day-chips

The booked passenger's trip-day map chips (design 07 §5.3, §6.4, S0-34). The driver's chips with riders' names
landed with the stop markers.

## CHANGELOG

### Added

- B14b: a booked passenger's trip-day map shows "You · 07:41" on their own stop and, on the way to a campus, "CST by 07:55".

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B14b | Cloud thread (Claude Sonnet): the passenger's trip-day chips, test first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                         | Recorded in full |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B14b | Claude decided: the passenger's "You" chip takes the live time of their stop once the driver shares it, else the stop's planned time. The live car's own chip is not built here. | 07 §5.3          |
