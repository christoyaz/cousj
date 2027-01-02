# 14 · Supply chain and SDLC

> Sources: 08 §24 (chapter 14); 08 §18. Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

Design: [08 §18](../design/08-security-privacy.md) and [09](../design/09-engineering-workflow.md).

## Workflow

- One student, with an AI pair. Work lands through squash-merged pull requests; `main` is not pushed to directly.
- Tests are written first. A change gets a review by its risk (small, normal, critical); critical paths are labelled by `.github/labeler.yml` and get two rounds and a security review. The pull request records findings and proofs ([`.github/PULL_REQUEST_TEMPLATE.md`](../../.github/PULL_REQUEST_TEMPLATE.md)).
- The reviews are done by AI models and the author, not by an independent human reviewer. This is a limit of the project.
- Local hooks (`.githooks/`): gitleaks and format check on commit, commit-message check, and checks before push. Hooks are a convenience; CI is the gate.

## The merge gate (`.github/workflows/pr-checks.yml`)

`ci-ok` is the required check. It fails unless each job it needs succeeded, and runs again in the merge queue.

| Area               | What runs                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Static             | lint, format, types, docs checks, environment and profile guards, i18n, cleartext-guard, native-guard (generated Android and iOS files, location permissions), compose-guard, stack-parity |
| SQL and migrations | SQL conventions, merged migrations unchanged, migration order, `db` lint, Splinter                                                                                                         |
| Secrets            | gitleaks with custom rules for secrets, phone numbers, USJ addresses and real-format plates (`security/gitleaks.toml`)                                                                     |
| SAST               | Semgrep CE (`p/typescript`, `p/react`, `p/secrets`, `p/owasp-top-ten`, and `security/semgrep/rules/`)                                                                                      |
| Dependencies       | osv-scanner on `pnpm-lock.yaml`, `pnpm audit --audit-level high`, licence allow-list                                                                                                       |
| Workflows          | actionlint, zizmor                                                                                                                                                                         |
| Tests              | unit and component tests with coverage floors, app bundle, console build                                                                                                                   |
| Database           | migrations from scratch, pgTAP including the generated RLS matrix, matrix coverage, data-inventory check, no test objects in a deployed-style database, a canary that must fail            |
| Services           | Edge Function tests, integration tests (Realtime topics), identity-provider tests, console end-to-end with Playwright and axe                                                              |

Nightly (`nightly.yml`): gitleaks over the whole history, osv-scanner, zizmor, and the pull-request suite when `main` moved. Weekly: docs PDFs and an iOS simulator run (`weekly.yml`), the test WAF (`waf-lane.yml`, scheduled) and a fresh install of the host stack (`compose-smoke.yml`). The ZAP/testssl workflow (`web-scan.yml`) is weekly and can be started by hand; its jobs are switched by repository variables and off by default.

No Android end-to-end run is part of the merge gate. A workflow started by hand runs the Maestro flows of `e2e/maestro/` on an emulator (`.github/workflows/android-e2e.yml`); some flows have passed on an emulator (Actions runs 51526829793 and 51526886920, Thu 24 Dec 2026, on branches); the whole set has not. The test WAF is scheduled weekly (`waf-lane.yml`) and also run by hand. An Android build in Expo can be started by hand (`eas-android-build.yml`, `tools/ci/eas-build.test.ts`; [run 52362491817](https://github.com/christoyaz/cousj/actions/runs/52362491817), 28 Dec 2026, succeeded).

## Pipeline and supply-chain hardening

- Actions are pinned to full commit SHAs; workflows start from read-only permissions; checkouts keep no credential.
- CI tools are fetched by version and checked by SHA-256 (`tools/ci/versions.json`); container images are pinned by digest (`infra/compose/images.lock`).
- pnpm: frozen lockfile, 7-day minimum release age (with named exclusions), dependency build scripts blocked (`allowBuilds: {}`), `trustPolicy: no-downgrade`, exotic sub-dependencies blocked (`pnpm-workspace.yaml`).
- The staging deploy runs after a change lands, holds one forced-command SSH key, and the host builds from a commit of `main`. It takes a database dump first and rolls back on a failed smoke test (`infra/scripts/deploy.sh`).
- Dependabot opens no routine update pull request; security updates still do. Routine updates are a grouped pass per milestone. Dependabot raises no alert for SHA-pinned Actions or image digests, so those rely on the review.

## Remediation times

| Severity | Fix within                                                           | If not             |
| -------- | -------------------------------------------------------------------- | ------------------ |
| Critical | before the next merge if a fix exists, else 7 days with a mitigation | feature work stops |
| High     | 30 days                                                              | a dated exception  |
| Medium   | 90 days                                                              | a dated exception  |
| Low      | next dependency cycle                                                |                    |

Exceptions are recorded in `osv-scanner.toml` with an expiry of at most 30 days, after which the scan blocks again. At this draft it holds none. Licence exceptions are in `security/licence-exceptions.yaml` and Splinter warnings accepted with a reason in `security/splinter-allow.yaml`.

## Not built yet

| Item (08 §18.1)                       | State                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SBOM                                  | Tool chosen (`pnpm sbom`, [ADR 0004](../adr/0004-sbom-tool.md)); run by hand on Thu 24 Dec 2026 at main `3b2b38a2`: 1,005 npm components (714 without development dependencies), none without a licence field; the output is not in the repository and the release workflow is written to generate it and has never run. It does not list container images, the Edge Functions' Deno imports or the app's native libraries |
| Trivy, ZAP, testssl, MobSF            | ZAP and testssl: one run against staging (31 Dec 2026, [chapter 16](16-security-testing-and-evidence.md#results)); the weekly switches are off by default. MobSF: one local run (25 Dec 2026). Trivy: pinned, run by hand, images only, no passing run yet (ADR 0034)                                                                                                                                                      |
| WAF test lane                         | Local lane and weekly job built, not a required check; staging names not built (B50a); see [Annex I](annex-i-waf-integration-summary.md)                                                                                                                                                                                                                                                                                   |
| k6 load test                          | Scripts and runner built; no run against the targets is recorded (B101)                                                                                                                                                                                                                                                                                                                                                    |
| OpenSSF Scorecard                     | Not built                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Release workflow with manual approval | Built (`.github/workflows/release.yml`), never run: it starts on a `v*` tag, and none exists                                                                                                                                                                                                                                                                                                                               |

## Making the SBOM and the licence list

```
pnpm sbom --sbom-format cyclonedx            # add --prod to leave out development dependencies
pnpm -r licenses list --prod --json          # production dependencies, grouped by licence
node tools/checks/licences.ts                # the licence rule, also run in pr-checks
```

On Thu 24 Dec 2026 the licence check passed for 864 packages (604 shipped in the app or the console); four data, style or font licences are listed for review.

TODO(docs): release-candidate scanner results and the first release run (B50, B106).
