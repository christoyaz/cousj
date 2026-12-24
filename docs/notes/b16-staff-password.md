# b16-staff-password

B16 card (B07 review): on staging the console's two staff personas get a private password from the host's
environment. Notes as built: `demo-reset.sh` sets it on the realm that already exists, before it grants a role (the
accounts closed, Keycloak restarted, the password set, the accounts opened), and refuses every mode while the value is
missing, holds the public password or is short; `demo-reset.sh staff-password` only sets it. `preflight.sh` refuses a
public or short value and warns on an empty one, so that a deploy before the value is typed goes on. Not built: `deploy.sh` does not set it, so a new host has the public password on those two accounts, with no
role from the demo data, until the script runs.

## CHANGELOG

### Changed

- B16: on staging the demo data's two staff accounts sign in with the host's own `STAFF_PERSONA_PASSWORD`;
  `demo-reset.sh` refuses to run without a private one.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B16  | Cloud thread (Claude Sonnet): the staff personas' private password on staging, tests first (stub host and a throwaway Keycloak), reviewed by Claude Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Recorded in full                       |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Thu 24 Dec 2026 | B16 | Decided by Claude (technical): the private password is set by `demo-reset.sh`, which grants the roles, through the Keycloak admin command inside the container, not by `deploy.sh` or the realm file (the import skips a realm that exists). The preflight a deploy runs only warns on an empty value, so no deploy fails before the value is typed; `preflight.sh staff-password`, which the reset runs, refuses it. Making the deploy refuse it too can follow once it is typed. | 08 §5.1; `docs/runbooks/demo-reset.md` |
