# b77-gate-ratings

Test parts of the ratings gate (G-X4): two ratings cases in the attack script, a test that the request screen shows the counts, and the
comment of `get_ride_request`. The core run with `features.ratings` on uses the runner's `core+ratings`
suite name (PR 1317). `features.ratings` stays off.

## CHANGELOG

### Added

- The attack script tries two ratings attacks: reading a hidden rating and rating a ride one was not on.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B77  | Cloud thread (Claude Sonnet): the ratings attack cases, run on the local stack, and the count test. |
