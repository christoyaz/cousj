# b47-dev-scheme

Only the development build registers the development client's link scheme (found while reading the MobSF scan).

## CHANGELOG

### Security

- Staging, production and test builds no longer register the development client's `exp+cousj` link scheme.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B47  | Cloud thread (Claude Sonnet, Opus critic): the dev client scheme kept to the development app. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B47 | Decided by Claude (technical, easy to undo): `exp+cousj` is registered by the development profile only. The `e2e` profile loses it too: it is a release build with no development client, and no flow opens the app through it. | app.config.ts    |
