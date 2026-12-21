# b16c-tenant-guard

Staging host fixes found on the real host (B16c): the `admin` account on Google's Ubuntu image, and the Realtime tenant after a restart outside a deploy.

## CHANGELOG

### Fixed

- B16c: `bootstrap-host.sh` makes an account with `adduser --ingroup admin` when the group `admin` already exists (Google's Ubuntu image has one); an existing group `deploy` is refused.
- B16c: a Realtime start outside a deploy (a crash, a reboot) no longer turns private-channels-only off: `deploy.sh` installs a trigger on the tenant row that forces `private_only` and the limits, and `smoke.sh` fails when it is missing.

## AI-USAGE

| Date            | Step | What was done                                                                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B16c | Cloud thread (Claude Sonnet): `ensure_user` with `--ingroup`, the tenant guard trigger and its smoke check, proved on Postgres 16. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full                                                       |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B16c | Decided by Claude: the Realtime tenant is kept private by a `before insert or update` trigger on `_realtime.tenants` (row `realtime-dev` only, limits as trigger arguments), not by a sidecar, a systemd unit or a check, because it holds at every start with no extra process and cannot be missed by a start path other than `deploy.sh`; `smoke.sh` checks that it is installed and on. | `infra/scripts/deploy.sh`, `bootstrap-host.sh`, `host-scripts.test.ts` |
| Mon 21 Dec 2026 | B16c | Decided by Claude: `ensure_user` passes `--ingroup admin` when the group admin exists (a sudoer by design); for deploy an existing group is refused, since it could carry rights the group-name check cannot see; that check (deploy in no other group than its own or `users`) stays.                                                                                                      | `infra/scripts/deploy.sh`, `bootstrap-host.sh`, `host-scripts.test.ts` |
