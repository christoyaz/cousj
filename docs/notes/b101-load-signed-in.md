# b101-load-signed-in

B101, part 2c: the signed-in k6 script. `load/k6/signed-in.js` has fictitious members read: on the local stack (profiles smoke and peak, the design's rates) searches, home, account state and conversations through the RPCs; on staging only search, My trips and trip details, one request every 4 seconds each. A 200 answer whose body is not what the read returns (a list for the search, JSON for the others) fails its check on every profile. Our staging API is accepted only for the profile `staging` (Christo's small runs of 23 and 24 Dec 2026: at most 20 members, at most 5 minutes, one check a turn, reads only, k6 aborts above 1 % failures); the origin is compared whole, with no pattern a look-alike host could match. The script follows no redirect, counts a rate-limited answer apart (a run in which every answer is rate-limited still ends green: read `rate_limited` in its summary) and, on staging, aborts above 1 % wrong answers. Its searches go through the `search-trips` Edge Function on staging, as the app does, and read the function's answer by its key `results` (the first version of this script read `trips`, which made the 24 Dec run 3 look as if all 20 first searches had failed: three of 20 did, see the evidence file in part 2e).

## CHANGELOG

### Added

- B101: `load/k6/signed-in.js`, the signed-in morning-peak scenario and the staging read profile, with the tests that load it under a stand-in for k6.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the signed-in k6 script and its tests of part 2, cut from the branch. |
