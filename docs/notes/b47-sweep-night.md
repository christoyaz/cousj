# b47-sweep-night

The campus sweep's integration test failed by the clock every late evening.

## CHANGELOG

### Fixed

- B47: the campus sweep's integration test no longer fails from about 22:15 to 04:15 Beirut.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                          |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B47  | Cloud thread (Claude Sonnet): made the two moved-trip cases of the campus sweep test valid at every hour; the sweep itself still copies trips by 24-hour steps, so the clock-change nights of 2027 need their own fix. |
