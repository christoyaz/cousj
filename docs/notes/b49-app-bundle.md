# b49-app-bundle

The first cut of the app's JavaScript toward 05 §16's 6 MB (B49). It does not reach it.

## CHANGELOG

### Changed

- B49: the app bundles zod's English messages only, 246 KB less JavaScript.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B49  | Cloud thread (Claude Sonnet): measured the bundle's parts and cut zod's locales out. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                           | Where  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Thu 24 Dec 2026 | B49  | Decided by Claude: only zod's English messages are bundled. Members see i18n strings, never a zod message. Tree shaking and library stubs are left out until they can be tried on a device; 6 MB stays the budget. | 05 §16 |
