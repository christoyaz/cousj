# b06-ios-ds12

The rest of the iPhone evidence set, in two runs after the signed-in one.

## CHANGELOG

### Added

- B06: the iOS lane's `ios-ds12-actions` and `ios-ds12-sizes` suites (DS-12): arrival, publish, search, chat, large
  text, pin and the small iPhone.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the DS-12 runs, two iPhone flows and the runner part. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                 |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| Thu 24 Dec 2026 | B06 | Decided by Claude (technical). DS-12 runs as three Codemagic builds, each under 60 minutes. On iPhone, publish and search go from the campus at the shown time, since Maestro cannot set the wheels; pub-01's refused arrival time is filmed on Android only. Flows run one at a time, so each can have its own persona. |     |
