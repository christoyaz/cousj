# b47-spoof-record

PT-RATE-05 passed on staging. A first run from a cloud session failed because it left through three addresses; the script
now names that cause and prints the status counts.

## CHANGELOG

### Fixed

- B47: the spoofed-header rate check names a second outgoing address as a possible cause when nothing is refused, and
  prints the count of answers per status.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B47  | Cloud thread (Claude Sonnet): ran the staging header check once, recorded it, fixed its words. |
