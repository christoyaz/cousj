# b45-demo-legal-texts

## CHANGELOG

### Added

- The demo's charter, privacy notice and live-location notice are published on staging (B45).

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B45  | Cloud thread (Claude Sonnet): the migration that publishes the three approved texts, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B45 | Decided by the student: the three legal texts are published on staging for the demo with invented data, naming "CoUSJ student project (competition version)" with the made-up address privacy@demo.usj.test. A later change of meaning goes back to the student.                                                                                                                         | 08 §20.8         |
| Thu 24 Dec 2026 | B45 | Decided by Claude: the publish runs only where `app.env` is `staging` or `local`, never where it is production or unset, and leaves a version that already exists. A database has no `app.env` while a new installation's migrations run, so a brand-new staging database would need the publish run again by a later migration. Members who had accepted these versions stay onboarded. | 08 §20.8         |
