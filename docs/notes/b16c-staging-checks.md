# b16c-staging-checks

Two checks aimed at staging, built and tested but not yet run there: PT-RATE-05 at the edge
(`tools/staging/rate-spoof.ts`) and the Realtime outsider check for the `user:` topic
(`tools/staging/realtime-outsider.ts`, also run against the local stack in the int suite). Both refuse any host
that is not the local stack or our staging host.

## CHANGELOG

### Added

- B16c: staging checks for a spoofed client address and a Realtime outsider (not yet run on staging).

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B16c | Cloud thread (Claude Sonnet): the two staging checks, test first; neither run on staging. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                 | Recorded in full  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Thu 24 Dec 2026 | B16c | Claude decided: PT-RATE-05 asks the Auth health path, called with no key,, ten requests over staging's edge cap, so no account or password is touched; Auth's audit row and Auth's own limits stay owed. | 08 §14.3, 01 §7.2 |
