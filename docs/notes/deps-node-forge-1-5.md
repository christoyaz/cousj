# deps-node-forge-1-5

A new advisory made the scan refuse every pull request; node-forge moves to the fixed version.

## CHANGELOG

### Security

- deps: node-forge 1.5.0 in both lockfiles, for GHSA-4f24-j528-49r3 and the other advisories of 27 Dec 2026 (development and CI tools only, never the app).

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Mon 28 Dec 2026 | deps | Claude Code (Sonnet), Opus reviews on the PR: node-forge moved to 1.5.0 |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                | Recorded in full |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Mon 28 Dec 2026 | deps | The student's PC manager asked for it: node-forge 1.5.0 at 1 day old, with a `minimumReleaseAgeExclude` entry and no ignore entry, after the package check of ADR 0005. | ADR 0005         |
