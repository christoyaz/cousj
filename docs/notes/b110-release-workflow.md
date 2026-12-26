# b110-release-workflow

The release workflow, drafted (B110).

## CHANGELOG

### Added

- B110: `release.yml`: a `v*` tag from the student ends in a draft GitHub release with the signed staging APK, the PDFs, the SBOM, the licence report and the security report. It has not run yet.

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B110 | Cloud thread (Claude Sonnet): wrote `release.yml`, its tests and the script that picks the release's notes. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                             | Source                          |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Sat 26 Dec 2026 | B110 | Decided by Claude: the upload key is read only by a `sign` job that checks out and installs nothing; the build job runs outside the environment `release`, so the student approves the signing once. | `.github/workflows/release.yml` |

## steps-status

```yaml
steps:
  B110:
    status: in-progress
    notes: 'release.yml written, not run yet. Owed: environment release and its secrets (the student), the version bump, the builds and the tag.'
```
