# b47-test-wait-limit

The app tests' waits give a slow CI runner 5 s, not 1 s.

## CHANGELOG

### Fixed

- B47: a slow CI runner no longer fails an app test on the 1 s wait of the testing library.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the 5 s wait limit for the app's test suites. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                       | Recorded in full         |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Thu 24 Dec 2026 | B47 | The PC manager's fix for a queue run lost to a slow test: React Native Testing Library's `asyncUtilTimeout` is 5 s in every app suite (each test still has 30 s). No assertion changes and no retry; a test proves a missing call still fails. | `src/test/jest-setup.ts` |
