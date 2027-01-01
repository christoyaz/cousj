# b105-fs-status

Feature card statuses (issue 1476, lane 2).

## CHANGELOG

### Fixed

- B105: the feature cards say `shipped` for the built core features and "designed, behind a flag, not enabled" for the extras; all 32 said `designed`.

## AI-USAGE

| Date           | Step | What was done                                                                                          |
| -------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| Fri 1 Jan 2027 | B105 | Cloud thread (Claude Sonnet): card statuses set to the template's words, and `docs:check` allows them. |

## decisions-log

| Date           | Id   | Decision                                                                                                                                                                                                                                       | Recorded in full             |
| -------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Fri 1 Jan 2027 | B105 | Decided by Claude (issue 1476): on a feature card, `shipped` means built into the app or console on main, not a release and not a claim that a phone ran it. `docs:check` also allows the template's switched-off wording, on the extras only. | `docs/features.yaml`, header |
