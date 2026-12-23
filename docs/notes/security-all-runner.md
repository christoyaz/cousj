# security-all-runner

B50 part 1: `pnpm security:all` (the reviewer kit of design 08 §25.7, local tools only) and the first rows of the
known-issues register.

The runner runs each tool, keeps its output in `security/reports/<date>/` and writes a summary with the commit and the
date. It passes only when every check ran in full and passed. It refuses a Docker on another machine, pins the
address the Supabase CLI connects to, refuses a database that does not hold the branch's migrations, and turns that
CLI's usage reporting off. zizmor runs its offline audits only, and actionlint needs shellcheck.

The last check runs the attack tests of `tools/pentest` (`pnpm int:test pentest`) and prints their register,
`security/pt-coverage.yaml`. It is NOT RUN without the folder or the register, when the register names a test file
that does not exist, when a test file there is not `*.int.test.ts`, and when anything but "all passed" is reported for
every file (skipped, todo, expected fail).

As built, against design 09 §4.14: Trivy is not in the run yet (not pinned in `tools/ci/versions.json`), and
native-guard is left to CI. The run's `README.md` lists everything it does not cover.

The register's five rows are the low findings of the audit of Thu 17 Dec 2026 that are still open, each re-checked on
the code on Wed 23 Dec 2026, and one risk design 08 §4.1 already accepts.

## CHANGELOG

### Added

- B50: `pnpm security:all` runs the local security tools and writes a dated reports pack; the known-issues register
  holds the open low findings.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): the security:all runner and the known-issues register; Sonnet checked the audit. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                  | Recorded in full                         |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): `security:all` counts a check that could not run as a failure of the whole run, so a report never reads as passed with a tool missing. It runs on the repository and the local stack only; ZAP and testssl come with the staging scan job. | design 09 §4.14; `tools/security/all.ts` |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): the checks get an allowed set of environment variables only, not a block-list, since three reviews each found one more variable that made a check pass without running. gitleaks also reads every file as text.                            | `tools/security/all.ts`                  |

## steps-status

```yaml
steps:
  B50:
    status: in-progress
    notes: 'part 1: pnpm security:all and the known-issues register'
```
