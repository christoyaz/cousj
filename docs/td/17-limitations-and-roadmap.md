# 17 · Known limitations and roadmap

> Sources: APP-CONCEPT §5 (later versions) and §6 (constraints), `docs/sd/known-issues.md`. Written at: B105 (complete), with the extras not shipped taken from B98's feature-freeze record. Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

State of main on 23 Dec 2026. Step statuses in [steps.md](../steps.md) lag behind the code, so this list was checked against the code.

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

| Area               | State                                                                                                                                                                                                             |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| USJ sign-in        | Keycloak stands in; no Entra registration has been made or tested                                                                                                                                                 |
| Account deletion   | Half built (B43): a member call schedules it and ends what is ahead; nothing erases the account yet, the app has no screen, and there is no replay after a restore ([decisions log](../decisions-log.md), 23 Dec) |
| Trip time or pin   | Changing a published trip's time or pin: the database part and the quote of a new departure time exist, the app's call and screen do not (B36)                                                                    |
| Console            | no sign-out in the shell and no timeouts (B19); the MFA page has component tests only; no places, holidays or jobs page                                                                                           |
| Routing on staging | a workflow can build and send the graph once `ROUTE_DATA_SEND` is `on`; no run of it and no graph on the host is recorded (B15)                                                                                   |
| Extras X1 to X7    | designed, behind flags, not enabled ([chapter 11](11-extras.md))                                                                                                                                                  |
| Testing            | Maestro flows not yet run on a device; no iOS result; no load test (B101); no penetration test (B99); no accessibility results table (B102); no usability test (B103)                                             |
| Operations         | no recorded backup or restore drill on the host; runbooks of B100 not written                                                                                                                                     |
| Documentation      | generated catalogues (settings, RPC, notifications, licences, RCM) not built; [rcm.yaml](../rcm.yaml) statuses lag                                                                                                |

## Accepted risks and open issues

The register is [known-issues.md](../sd/known-issues.md). It holds its first rows (KI-01 to KI-05: open low findings and one accepted risk), and will be completed at the fix rounds. It is not a statement that there are no other defects.

TODO(docs): the open P2/P3 issues and accepted residual risks from known-issues.md (B98 to B106).

## No error tracking

No error-tracking server or SDK is used (decision of 15 Dec 2026). Crashes on phones are learned only from users' reports.

## Roadmap

**First, finish version 1:** the rows of the table above, then the quality gates and deliverables (steps B98 to B114).

**Extras, one at a time, after the core gate:** photo and car details; traffic provider; fair pricing and Impact USJ; ratings and reliability counts; emergency screen; wallet in test mode; comforts.

**Later versions (APP-CONCEPT §5):** women-only rides; a per-user impact dashboard; more console tools (map picker, CSV export, charts); French and Arabic with right-to-left layout; dark mode; weekend trips home and events.

TODO(docs): the extras not shipped, from the feature-freeze record (B98).
