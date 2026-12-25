# b13a-pg-net-wake

The deploy closed the database's own way of calling its functions, so no push could be sent (B13a).

A host that lacked the right and holds queued pushes and registered phones needs a look before the deploy that grants it: DG chapter 06a, step 6.

## CHANGELOG

### Fixed

- B13a: the deploy leaves the database able to call its functions, so pushes are sent and an action that notifies a registered phone no longer fails. On a host already set up, this takes effect from the second deploy: the first only installs the new script.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                                                                      |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B13a | Cloud thread (Claude Sonnet): found that `deploy.sh`'s `pg_net` lockdown removed `postgres`'s only right to call out; fix, a test that runs the script's own SQL, proof on full deploys in a throwaway VM and a restored dump; narrowed to the grant after review. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full          |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Fri 25 Dec 2026 | B13a | Decided by Claude, after a review of the first version: `postgres`, which owns `private.call_function`, gets back by name what `net.http_post` runs; no other role does. The deploy does nothing else: it runs no job and cancels no push, since that work shared the grant's transaction, could deadlock with a member's request and would undo the grant if it failed. On a host that lacked the right and holds queued pushes and registered phones, they are sent within minutes of the grant, however old (reminders excepted, which are dropped when late), and the failed jobs catch up on their next runs and may notify about old events: the guide gives the statement that drops the rows already queued (DG 06a, step 6). The smoke check that guards this lands only after a green deploy of this change. | `infra/scripts/deploy.sh` |
