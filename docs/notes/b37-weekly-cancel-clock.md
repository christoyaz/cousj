# b37-weekly-cancel-clock

The weekly-cancel database test no longer depends on the time of day (B37).

## CHANGELOG

### Fixed

- B37: the database test of weekly cancelling failed every evening from 19:30 Beirut; its trip now leaves 15 hours later.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the weekly-cancel test made independent of the hour. |
