# b23-staff-step

The first nightly demo reset on staging (27 Dec, run 52038332027) stopped while preparing the console's staff accounts,
just after the Keycloak restart, and its public log could not say at which step or why.

## CHANGELOG

### Fixed

- B23: the demo reset waits for the Keycloak admin after the restart, tries a failed password step once more, and its own log lines name the step that failed and why.

## AI-USAGE

| Date            | Step | What was done                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B23  | Cloud thread (Claude Sonnet): made the demo reset's staff step wait for Keycloak and report why it failed. |
