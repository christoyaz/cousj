## CHANGELOG

### Fixed

- B84: a seat the passenger's test wallet cannot cover now leaves the request pending, says why and tells the passenger (behind `wallet.enabled`, off).

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B84  | Cloud thread (Claude Sonnet): the short-balance outcome of accept, its tests, critique by Opus. |

## decisions-log

| Date | Id | Decision | |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | |
| Mon 28 Dec 2026 | B84 | Decided by Claude: `request.needs_funds` opens the trip page, not M29 (the other side's answer page); it is sent once per request and member; the driver of an invite gets it as a push as well, since the notice service has one push rule per event (03 §3.20 says in the app only). | |
