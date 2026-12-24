# Signing in as a persona (dev only)

Every persona of the realm `usj-dev` is fictitious (design 02 §14.2–§14.3). These values work only on the
local stack and in CI; they are not secrets.

- **Username:** the persona's `username` in `packages/test-fixtures/personas.json`, for example
  `karim.haddad`, or their e-mail (`karim.haddad@net.demo.usj.test`).
- **Password:** `cousj-demo`, the same for every persona.
- **On staging** the two staff personas, `joseph.chahine` and `lina.fares`, have a private password instead
  (`docs/runbooks/demo-reset.md`, "The staff password").

The four edge personas (`guest.acct1`, `foreign.tenant`, `lookalike`, `no.oid`) sign in to Keycloak too;
CoUSJ's sign-in hooks refuse them (B09).
