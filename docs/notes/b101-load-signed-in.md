# b101-load-signed-in

B101, part 2c-i: the signed-in k6 script on the local stack. `load/k6/signed-in.js` has fictitious members read the app's busiest calls through the RPCs (search 50 %, home 20 %, account state 15 %, conversations 15 %), with the profiles smoke (5 requests a second for 20 s) and peak (the ramp and burst of the morning-peak script). It accepts only the local stack and refuses every other target and any profile but smoke and peak by itself, follows no redirect, counts a rate-limited answer apart (a run in which every answer is rate-limited still ends green: read `rate_limited` in its summary) and fails the check of a 200 answer whose body is not what the read returns (a list for the search, JSON for the others). The members come from the token file the runner mounts. The staging read profile (Christo's small runs of 23 and 24 Dec 2026), its evidence and the Realtime and live scripts come in later parts; nothing here starts a run.

## CHANGELOG

### Added

- B101: `load/k6/signed-in.js`, the signed-in morning-peak scenario on the local stack, with the tests that load it under a stand-in for k6.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the signed-in k6 script for the local stack, rebuilt without the staging profile. |
