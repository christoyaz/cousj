# b23-reset-workflow

The nightly demo reset (design 09 §5.7): `demo-reset.yml` reloads staging's demo data with the reset-only key of
`demo-reset.sh allow-key`. Off until the student sets the key, the `staging-e2e` environment and
`STAGING_DEMO_RESET=on`.

## CHANGELOG

### Added

- B23: staging's demo data can reload every night, once the student adds the reset key.

## AI-USAGE

| Date            | Step | What was done                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the nightly demo reset workflow, tests first with a stub ssh, reviewed by Claude Opus. |
| Fri 25 Dec 2026 | B23  | Cloud thread (Claude Sonnet): brought up to date on the merged reset key.                                            |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                         | Recorded in full                       |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| Thu 24 Dec 2026 | B23 | Decided by Claude (technical): the reset is its own workflow at 22:17 UTC, paused by the repository variable `STAGING_DEMO_RESET`, outside the deploy queue (it waits and retries on the host's lock). Only the script's own lines reach the public log. The student's yes to the reset: 24 Dec. | 09 §5.7; `docs/runbooks/demo-reset.md` |
