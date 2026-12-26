# 17 · Known limitations and roadmap

> Sources: APP-CONCEPT §5 (later versions) and §6 (constraints), `docs/sd/known-issues.md`. Written at: B105 (complete), with the extras not shipped taken from B98's feature-freeze record. Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

State of main on 24 Dec 2026. Step statuses in [steps.md](../steps.md) lag behind the code, so this list was checked against the code.

## Limits of the product (by design)

| Limit                  | Detail                                                                                                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trips                  | only between a member's area and one USJ campus; no campus-to-campus trip, no free destination                                                                                   |
| Wallet                 | even once built (X6), fictitious money only; real money needs a licensed partner, a USJ legal opinion and STI's validation                                                       |
| iOS                    | without USJ's Apple team: simulator only, no real iPhone and no iOS push                                                                                                         |
| Traffic                | ETAs are OSRM times with time-of-day factors, not live traffic                                                                                                                   |
| Open routes inside USJ | a deliberate choice, limited by USJ-only access and a hint at the departure pin                                                                                                  |
| Accounts               | a PSG or part-time teacher account that USJ's directory does not cover has no other way to sign in; STI's remedy is to include it in the directory assignment (design 09 §10.10) |
| Language, display      | English only; light theme only                                                                                                                                                   |
| Offline                | the app needs the network; no offline trip card (X7)                                                                                                                             |

## Not finished in version 1

| Area               | State                                                                                                                                                                                                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| USJ sign-in        | Keycloak stands in; no Entra registration has been made or tested                                                                                                                                                                                                                                           |
| Account deletion   | Built in the database (B43): a member call schedules it and a job completes it between the seventh and the tenth day, with stated holds; the app has the request screen; there is no published web page and no replay after a restore ([decisions log](../decisions-log.md), 23 Dec)                        |
| Trip pin           | Changing a published trip's pin: the database part exists, no app screen sends it (B36). Departure time and promised arrival can be changed on Edit trip                                                                                                                                                    |
| Repeating trips    | a driver stops a repeating trip from its cancel sheet; pausing and resuming have no screen; Edit trip changes every week; skipping one date without cancelling it has no screen                                                                                                                             |
| Search             | ranking by routed detour is served when a route server runs, otherwise results are ordered by the estimate; its timing with refinement is not measured (B30)                                                                                                                                                |
| Console            | sign-in, route guard, Sign out and timeouts are built; sign-in with a one-time code runs on a local stack and in CI (#808), and Sign out and the timeouts are not recorded (B19); no places (beyond campus gates) or jobs page                                                                              |
| Routing on staging | a workflow can build and send the graph once `ROUTE_DATA_SEND` is `on`; a graph was built and installed on staging on 26 December 2026 (B15)                                                                                                                                                                |
| Extras X1 to X7    | designed, behind flags, not enabled ([chapter 11](11-extras.md))                                                                                                                                                                                                                                            |
| Testing            | no run of the whole Maestro set has passed (some flows have passed on an emulator); no recorded run of the Expo build workflow; no iOS result; load test only partly run (B101); no penetration-test report (B99, local attack tests only); no accessibility results table (B102); no usability test (B103) |
| Operations         | a scheduled staging backup passed on 24 Dec (reported by the project owner and logged in `docs/notes/b51-catch-up-3.md`; no run output is kept); restore drill run locally only, not on the host; runbooks of B100 written, most never run                                                                  |
| Documentation      | generated catalogues of settings, notifications and the RCM not built; [rcm.yaml](../rcm.yaml) statuses lag                                                                                                                                                                                                 |

## Accepted risks and open issues

The register is [known-issues.md](../sd/known-issues.md). It holds its first rows (KI-01 to KI-05: two fixed, two open low findings and one accepted risk), and will be completed at the fix rounds. It is not a statement that there are no other defects.

On 26 Dec the [known-issues register](../sd/known-issues.md) holds one open low finding (KI-04) and one accepted risk (KI-05).

TODO(docs): the register as it stands at the freeze (B98 to B106).

## No error tracking

No error-tracking server or SDK is used (decision of 15 Dec 2026). Crashes on phones are learned only from users' reports.

## Roadmap

**First, finish version 1:** the rows of the table above, then the quality gates and deliverables (steps B98 to B114).

**Extras, one at a time, after the core gate:** photo and car details; traffic provider; fair pricing and Impact USJ; ratings and reliability counts; emergency screen; wallet in test mode; comforts.

**Later versions (APP-CONCEPT §5):** women-only rides; a per-user impact dashboard; more console tools (map picker, CSV export, charts); French and Arabic with right-to-left layout; dark mode; weekend trips home and events.

TODO(docs): the extras not shipped, from the feature-freeze record (B98).
