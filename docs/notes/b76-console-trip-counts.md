# b76-console-trip-counts

The console's reliability block counts a driver's marks once per trip, as the member's own summary does.

## CHANGELOG

### Fixed

- B76: the console counted one missed trip several times for a driver, once per passenger.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B76  | Cloud thread (Claude Sonnet): the console counts marks by 02 §6.8.1, test first. |
