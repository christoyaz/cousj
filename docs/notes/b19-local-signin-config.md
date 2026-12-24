## CHANGELOG

### Fixed

- B19: two tests pin the local stack's sign-in settings in `supabase/config.toml`: the exact list of redirect addresses (the console's two local callbacks and nothing else new, no wildcard) and the authenticator-app factor on, phone factors off. The settings themselves already landed with the console sign-in test (#808); a change that drops or widens them now turns a check red.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B19  | Found the local settings fix had landed meanwhile, dropped my own copy of it and of the guide text, and kept the two pinning tests (red against the old file, green on main's). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                              | Ref |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B19 | Decided by Claude (technical, easy to undo). The redirect list is compared as a whole, without its order, so a new entry or a wildcard turns the test red and is a decision. Staging and production take their lists from `infra/compose`, which this does not touch. |     |
