# deps-osv-31dec

The scan refused every pull request on new advisories; both lockfiles move to fixed versions.

## CHANGELOG

### Security

- deps: glob 15, minimatch 11.0.26, ws 7.5.16 and 8.23.4, js-yaml 3.15.3 and 4.3.3, and tar 8.2.3 in the EAS lockfile, for 47 advisories of 31 Dec 2026 (development and CI tools only).

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Thu 31 Dec 2026 | deps | Claude Code (Sonnet), Opus reviews on the PR: the dependency fix for the red scan |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                 | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 31 Dec 2026 | deps | The student's PC manager asked for it: fix all 47 advisories with no ignore entry; glob moves a major (14 to 15) because no 14 release is clean, and our patches follow. | ADR 0005         |
