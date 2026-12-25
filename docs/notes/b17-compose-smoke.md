# b17-compose-smoke

The weekly job that installs the production compose on an empty runner (B17).

## CHANGELOG

### Added

- B17: every week the production stack is installed from nothing on a test machine, deployed again, and checked.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B17  | Cloud thread (Claude Sonnet): compose-smoke.yml and its script, run first in the thread's VM. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B17 | Decided by Claude: compose-smoke is its own workflow (Saturday 09:17 UTC), not a job of weekly.yml, whose 04:00 UTC start is in the hours to keep free; it also runs on a pull request that changes it.                       | design 09 §5.4   |
| Thu 24 Dec 2026 | B17 | Decided by Claude: the job installs with the host's deploy.sh under APP_ENV=staging, not a second boot path under APP_ENV=ci, which preflight refuses; the flow and the restore drill are the next part.                      | design 09 §5.4   |
| Thu 24 Dec 2026 | B17 | Decided by Claude: before the install, the job gives the runner's Docker a host's open-file limit (hard 524288): the pooler asks for 100000, a hosted runner refuses it and the first run failed. No production file changes. | design 01 §5.3   |
