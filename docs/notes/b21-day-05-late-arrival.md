# b21-day-05-late-arrival

The demo's late-arrival phone flow (day-05) and a way to date the local demo back for it.

## CHANGELOG

### Added

- B21: the `day-05` late-arrival flow, and `pnpm demo:reset --target local --ago <minutes>` to date the demo back.

## AI-USAGE

| Date            | Step | What was done                                                                                        |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Claude wrote the day-05 flow and the `--ago` option, test first; the flow is not yet run on a phone. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                     | Recorded in full            |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Thu 24 Dec 2026 | B21 | day-05 gets its past promise by dating the whole local demo back (`--ago`), not by editing rows; local only, as `demo:reset` itself.                                         | `tripday/late-arrival.yaml` |
| Thu 24 Dec 2026 | B21 | Correction to the 23 Dec row on the trip day flows: `day-05` is now written, as `tripday/late-arrival.yaml`. It stays out of the suites, so it can only race the auto-close. | `tripday/late-arrival.yaml` |
