# b13a-pg-net-wake

The deploy closed the database's own way of calling its functions, so no push could be sent (B13a).

## CHANGELOG

### Fixed

- B13a: the deploy leaves the database able to call its functions, so pushes are sent and an action that notifies a registered phone no longer fails. On a host already set up, this takes effect from the second deploy: the first only installs the new script.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B13a | Cloud thread (Claude Sonnet): found that `deploy.sh`'s `pg_net` lockdown removed `postgres`'s only right to call out; fix, a test that runs the script's own SQL, proof on full deploys in a throwaway VM and a restored dump. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                             | Recorded in full          |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Fri 25 Dec 2026 | B13a | Decided by Claude: `postgres`, which owns `private.call_function`, gets back by name what `net.http_post` runs; no other role does. On a host that lacked the right, the deploy first runs the jobs that had failed, then cancels every push due by then (`wake_was_closed`), so none arrives in a late burst; the inbox rows stay. The smoke check that guards this lands only after a green deploy of this change. | `infra/scripts/deploy.sh` |
