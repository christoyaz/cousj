# b101-load-signed-in

B101, part 2c: the signed-in k6 script. `load/k6/signed-in.js` has fictitious members search, open My trips and trip details, read their home and conversations, one request every few seconds each. On the local stack it takes the profiles smoke and peak. Our staging API is accepted only for the profile `staging` (Christo's small runs of 23 and 24 Dec 2026: at most 20 members, at most 5 minutes, one check a turn, reads only, k6 aborts above 1 % failures); the origin is compared whole, with no pattern a look-alike host could match. The script follows no redirect, counts a rate-limited answer apart and fails the run on any other wrong answer. Its searches go through the `search-trips` Edge Function on staging, as the app does, and read the function's answer by its key `results` (the first version of this script read `trips`, which made the 24 Dec run 3 look as if all 20 first searches had failed: three of 20 did, see the evidence file in part 2e).

## CHANGELOG

### Added

- B101: `load/k6/signed-in.js`, the signed-in morning-peak scenario and the staging read profile, with the tests that load it under a stand-in for k6.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the signed-in k6 script and its tests of part 2, cut from the branch. |
