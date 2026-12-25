# B17 — the nightly log search (PT-LOG-01)

## CHANGELOG

### Added

- B17: a nightly job searches staging's logs of the last 24 hours for personal data and secrets and fails on a find.
  It is off until the key, the environment and the variable `STAGING_LOG_SCAN` exist (`docs/runbooks/log-scan.md`).

## AI-USAGE

| Date            | Step | What                                                                                       |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B17  | Cloud thread (Claude Sonnet, Opus reviewer): the log search, its nightly job, the runbook. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B17-L1 | Decided by Claude: the logs are searched on the host and only counts come back, since the nightly's job log is public; the design had the lines pulled to the runner. A script of its own, `log-scan.sh`, is the key's only command, instead of `demo-reset.sh logs`, so the nightly's key cannot wipe data. | 09 §5.7          |
