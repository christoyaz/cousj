# b55-keycloak-26-8-3

Keycloak 26.8.3 for the G-Q dependency pass (B55), split from the library part so it can land in the server order.

## CHANGELOG

### Changed

- B55: Keycloak 26.8.3 (the fictitious identity provider, by digest in `infra/compose/images.lock`); it was 26.8.2.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B55  | Cloud thread (Claude Sonnet 5.5): Keycloak 26.8.2 to 26.8.3, its pins, tests and docs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                     | Ref                                    |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Thu 24 Dec 2026 | B55 | Decided by Claude: Keycloak moves to 26.8.3, the newest patch at least 7 days old (26.8.4 is from 23 Dec); it is its own pull request because it changes the staging deploy. | `docs/adr/0001-workspace-toolchain.md` |
