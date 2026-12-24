# b23-faculties

The faculty list on every host.

## CHANGELOG

### Fixed

- Deployed hosts had no faculty, so a new member could not finish "About you". A migration now adds 31 faculties,
  schools and institutes and 2 services, and every onboarded demo member has one.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Wed 9 Dec 2026  | B23  | Cloud lane (Claude): the faculty rows and the demo members' faculties. |
| Thu 24 Dec 2026 | B23  | Cloud thread (Claude Sonnet): moved the rows into a migration.         |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                      | Recorded in full        |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Thu 24 Dec 2026 | B23 | Decided by Claude: DQ-5's suggestion. Codes and campuses from campuses.json; the English names are Claude's renderings, provisional until USJ or the student checks them; ESAR/ESAB, FdLT, ESTS, IGE, ESMOD and CPM left out. | the migration's comment |
