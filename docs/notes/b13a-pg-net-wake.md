# b13a-pg-net-wake

The deploy closed the database's own way of calling its functions, so no push could be sent (B13a).

## CHANGELOG

### Fixed

- B13a: after a deploy the database can call its functions again, so pushes are sent and an action that notifies a registered phone no longer fails.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B13a | Cloud thread (Claude Sonnet): found that `deploy.sh`'s `pg_net` lockdown removed `postgres`'s only right to call out; fix, a test that runs the script's own SQL, proof on full deploys in a throwaway VM and a restored dump. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full          |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Fri 25 Dec 2026 | B13a | Decided by Claude: `postgres`, which owns `private.call_function`, gets back by name what `net.http_post` runs; `anon`, `authenticated`, `service_role` and PUBLIC stay closed. On a host that lacked the right, the deploy cancels pushes that have been due for over an hour (`wake_was_closed`), so none arrives in a late burst; the inbox rows stay. Jobs that failed meanwhile catch up and notify then. | `infra/scripts/deploy.sh` |
