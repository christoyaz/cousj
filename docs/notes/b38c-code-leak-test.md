# b38c-code-leak-test

The pgTAP check that the driver's `get_trip` answer never holds the pickup code (`49-get-trip-seat-code-state`) searched the whole answer for the code's digits, so a timestamp or a uuid with the same digits failed it by chance. It now looks for the code at any depth, as a number equal to it or inside a string or key, with uuids and timestamps cut out first; the helper has its own leak and false-alarm assertions.

## CHANGELOG

### Fixed

- A database test of the pickup code could fail by chance on a timestamp or an id holding the same digits.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38c | Cloud thread (Claude Sonnet): the pickup-code leak test reads the answer's values, not its digits. |
