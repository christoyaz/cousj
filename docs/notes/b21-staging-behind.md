# b21-staging-behind

The staging half of the nightly's `changed` job.

## CHANGELOG

### Added

- B21: the nightly can fail when staging lacks a change of `main` in what a deploy ships
  (job `staging-behind`, off until switched on: `docs/runbooks/staging-behind.md`).

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B21  | Test first: `tools/ci/staging-behind.ts`, its nightly job and its runbook. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B21 | Decided by Claude (technical): a commit under 90 minutes old is not yet owed to staging, and an unreadable `ops-health` is asked for four minutes, so a landing or a deploy just before the nightly stops no line. The paths are the design's three plus `packages/` and the root package files, which a deploy builds from, and `tools/seed/`, which the demo reset runs from the deployed release. The check has its own variable, off by default, and no nightly job waits on it, since none tests against staging. | 09 §5.3          |
