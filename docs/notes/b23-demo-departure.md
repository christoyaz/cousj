# b23-demo-departure

Today's demo trip fits a reset run 10 to 15 minutes before the demo, so DS-07 plays as the script says.

Notes as built:

- TODAY departs 8 minutes after the reset (it was 3 min 40 s) with a promise of departure + 50 min (it was + 40). Any
  demo start in that span arrives after the departure, inside the early-arrival warning (departure + half the leg),
  and before the promise at the slowest estimate.
- The phone flows start and arrive right after their own reset: `tools/ci/maestro-run.ts` asks for the old 220 s with
  `demo:reset --today-in 220`, and a flow run by hand takes the same flag (their headers).
- Not yet seen on a device or on staging.

## CHANGELOG

### Fixed

- Today's demo trip no longer shows as running late, or skips the early-arrival warning, after an early reset.

## AI-USAGE

| Date            | Step | What was done                                                        |
| --------------- | ---- | -------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the demo trip's departure and promise. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                             | Recorded in full                 |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Thu 24 Dec 2026 | B23 | Today's demo trip departs 8 min after the reset with a promise 50 min later (past 02 §14.4's 20 to 40), so DS-07 plays as written; flows keep 220 s. | docs/presentation/demo-script.md |
