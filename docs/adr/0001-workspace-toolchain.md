# ADR 0001: the workspace toolchain (B01a)

- **Status:** accepted, Sat 17 Oct 2026
- **Step:** B01a (repository bootstrap: the rails)
- **Design:** 09 §2.3 (workspace and pins), §2.5 (TypeScript), §2.6 (lint and format), §4.1 (Vitest)

## Context

The repository rule says no new dependency without an ADR, a licence line and a cost row. B01a adds
the workspace's first dependencies, all of them development tools that design 09 already names. None
ships in the app or the console. B01b creates the rest of `docs/`; this record comes first because
the rule binds the first merge.

## Decision

Pin pnpm through Corepack and add these development dependencies. pnpm's `minimumReleaseAge`
(7 days) chose the versions; the lockfile is the source of truth.

| Package                 | Version (locked) | Used for                                                                        | Licence    | Cost |
| ----------------------- | ---------------- | ------------------------------------------------------------------------------- | ---------- | ---- |
| pnpm (`packageManager`) | 11.28.5          | package manager and workspaces (09 §2.3)                                        | MIT        | $0   |
| `typescript`            | 6.0.3            | type checking (09 §2.5)                                                         | Apache-2.0 | $0   |
| `eslint`, `@eslint/js`  | 9.39.5           | linting (09 §2.6)                                                               | MIT        | $0   |
| `typescript-eslint`     | 8.71.1           | TypeScript lint rules (09 §2.6)                                                 | MIT        | $0   |
| `globals`               | 17.13.0          | ESLint's Node globals                                                           | MIT        | $0   |
| `prettier`              | 3.9.9            | formatting, and the staged-content check of the pre-commit hook (09 §2.6, §2.7) | MIT        | $0   |
| `vitest`                | 5.0.3            | unit tests of `tools/` (09 §4.1)                                                | MIT        | $0   |
| `@types/node`           | 24.19.2          | Node type definitions                                                           | MIT        | $0   |

Tools installed on the PC, not in the lockfile:

| Tool                        | Version                                  | Used for                                                                                  | Licence    | Cost                             |
| --------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------- | ---------- | -------------------------------- |
| gitleaks                    | 8.30.1 (GitHub release, SHA-256 checked) | the pre-commit secret and personal-data scan (08 §22.3)                                   | MIT        | $0                               |
| Codex CLI (`@openai/codex`) | 0.162.1                                  | the second-model review of every PR (design index S0-146); never a dependency of the code | Apache-2.0 | the student's ChatGPT plan quota |

## Consequences

- Every package is MIT or Apache-2.0, inside 09 A3's allow-list; nothing is copyleft.
- Dependabot (B02) proposes updates; a major version needs its own ADR line here.
- `pnpm test` runs the gitleaks rule tests, so CI must install the same pinned gitleaks (B02).

## Amended Sat 17 Oct 2026 (B01b)

B01b adds one development dependency and one container for the docs tools (design 09 §9.3, §9.4).
They stay under this record, which lists the build tools, so that ADR 0002 and 0003 keep the
numbers 09 §9.5 gives them (environments, the iOS lane).

| Package or image                    | Version (locked)                                                        | Used for                                                                                                    | Licence                                                                                                                                                                         | Cost |
| ----------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `yaml`                              | 2.9.1                                                                   | reading `docs/rcm.yaml`, `docs/features.yaml` and `docs/steps-status.yaml` in `tools/docs/` and `rcm-check` | ISC                                                                                                                                                                             | $0   |
| `pandoc/latex` (Docker image)       | 3.11.0, pinned by digest `sha256:cdbf139f…3b277` in `tools/docs/pdf.ts` | `pnpm docs:pdf`: the PDFs of the deliverables (09 §9.4)                                                     | pandoc GPL-2.0-or-later; TeX Live's free licences (LPPL and others); the Latin Modern fonts embedded in the PDFs, GUST Font License                                             | $0   |
| `minlag/mermaid-cli` (Docker image) | 12.0.0, pinned by digest `sha256:18938e53…acb10` in `tools/docs/pdf.ts` | `pnpm docs:pdf`: draws the Mermaid diagrams of those PDFs (added Sat 26 Dec 2026, B105)                     | mermaid-cli and Mermaid MIT; Puppeteer Apache-2.0; Chromium and the image's system packages under their own free licences; the Recursive font embedded in the drawings, OFL-1.1 | $0   |

- `yaml` has no dependencies. Like the rest of this record, it never ships in the app or the console.
- The pandoc image runs only on the PC and in CI, with no network, and nothing from it ships: the
  PDFs are our documents, and the GUST Font License allows embedding the fonts. Using a GPL program
  as a build tool puts no condition on the repository's licence.
- The mermaid-cli image runs only on the PC and in CI, with no network, and sees only the folder of
  collected diagrams; nothing from it ships but the drawings of our own diagrams, with the Recursive
  font's letters embedded, which the OFL allows.
- Docker is already part of the toolchain (design 01 §5.2.1, for the local backend); Docker
  Desktop is free for the student's personal and education use (01 §3.1).

## Amended Sat 17 Oct 2026 (B02a)

B02a adds CI tools and GitHub Actions (design 09 §5.1, §5.11; 08 §18.2). The tools are installed by
`tools/ci/fetch-tool.ts` from `tools/ci/versions.json`, by version with a SHA-256 check; every Action is
pinned to a commit SHA with its version in a comment. None of them ships.

| Tool or Action            | Version (pinned)                                                                                 | Used for                                      | Licence | Cost                |
| ------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------- | ------- | ------------------- |
| gitleaks (CI)             | 8.30.1 (already used by the pre-commit hook)                                                     | secrets and personal data on the PR's commits | MIT     | $0                  |
| actionlint                | 1.7.12                                                                                           | workflow lint                                 | MIT     | $0                  |
| zizmor                    | 1.30.1 (GitHub's recorded asset digest and its SLSA attestation; no checksums file is published) | workflow security audit                       | MIT     | $0                  |
| `actions/checkout`        | v7.0.1 `3d3c42e5…`                                                                               | checkout without persisted credentials        | MIT     | $0                  |
| `actions/setup-node`      | v7.0.0 `82076278…`                                                                               | Node from `.nvmrc`                            | MIT     | $0                  |
| `actions/cache`           | v6.1.0 `55cc8345…`                                                                               | the pnpm store, keyed on the lockfile         | MIT     | $0                  |
| `actions/upload-artifact` | v7.0.1 `043fb46d…`                                                                               | the unit job's JUnit report                   | MIT     | $0                  |
| `actions/labeler`         | v7.0.0 `bf12e9b0…`                                                                               | the `security-critical` label by path         | MIT     | $0                  |
| GitHub Actions minutes    | GitHub Pro's 3,000 Linux minutes a month                                                         | every ready PR (design 09 §5.10)              | —       | $0 inside the quota |

- pnpm comes through Corepack (bundled with Node 24), which checks the sha512 of the `packageManager`
  pin; `pnpm/action-setup` was not used because it drops that hash.
- Every pick was the newest release published at least 14 days earlier; Dependabot (B02b) proposes the
  Action updates, and `tools/ci/versions.json` is bumped by hand.

## Amended Sat 17 Oct 2026 (B02b)

B02b adds two scanners and two install-policy settings (08 §18.1; S0-151, S0-152).

| Tool, image or setting           | Version (pinned)                                                   | Used for                                                                            | Licence                                                                                                                                  | Cost |
| -------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| osv-scanner                      | 2.6.0 (SHA-256 in `tools/ci/versions.json`)                        | known vulnerabilities in `pnpm-lock.yaml`                                           | Apache-2.0                                                                                                                               | $0   |
| `semgrep/semgrep` (Docker image) | 1.179.0, digest `sha256:93963d92…e01b` in `tools/ci/versions.json` | dangerous code patterns, with the registry packs fetched at run time                | LGPL-2.1 engine; the image also holds Semgrep's proprietary Pro engine, never run (S0-151; its licence-exceptions entry comes with B02c) | $0   |
| `trustPolicy: no-downgrade`      | `pnpm-workspace.yaml`                                              | refuses a version whose publishing trust evidence is weaker than an earlier one's   | —                                                                                                                                        | $0   |
| `blockExoticSubdeps: true`       | `pnpm-workspace.yaml`                                              | refuses sub-dependencies from git or tarball URLs (pnpm 11's default, written down) | —                                                                                                                                        | $0   |

- `pnpm audit` is part of pnpm and uses npm's advisory service: no new tool.
- osv-scanner exits 0 when it cannot reach its database; `tools/ci/osv.ts` fails on any error it
  reports, so a scan that did not happen never passes.
- The SBOM tool is ADR 0004 (`pnpm sbom`, no new tool).

## Amended Sun 18 Oct 2026 (B02c)

B02c adds the licence check and the coverage floor (09 A3, §4.12; S0-152).

| Tool or data             | Version (pinned)                                                 | Used for                                                                                     | Licence                                                    | Cost |
| ------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---- |
| `@vitest/coverage-v8`    | 5.0.3, the same version as Vitest (a dev dependency of `tools/`) | the 90 % lines-and-branches floor of `tools/`                                                | MIT                                                        | $0   |
| SPDX licence list (data) | v3.29.0, SHA-256 in `tools/checks/osi-list.ts`                   | the OSI-approved ids in `security/osi-licences.json`; only the ids are kept, no licence text | facts only (the list states no licence of its own, S0-152) | $0   |

- The licence check reads `pnpm licenses list`, built into the pinned pnpm: no new tool.
- The Semgrep image's licence exception, promised in the B02b amendment, is the second entry of
  `security/licence-exceptions.yaml`.

## Amended Sun 18 Oct 2026 (B03a)

B03a adds the local backend stack and the `db` job (01 §5.2; 09 §5.2; S0-153).

| Tool or image                                  | Version (pinned)                                                                                                             | Used for                                                | Licence                                                                             | Cost |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---- |
| `supabase` (npm dev dependency)                | 2.119.0, exact, the newest release at least 14 days old; no install script (its platform binaries are optional dependencies) | the local stack, `supabase test db`, `supabase db lint` | MIT                                                                                 | $0   |
| `supabase/postgres` (the CLI's database image) | 17.11.0.002, by digest in `infra/compose/images.lock`                                                                        | Postgres 17 with PostGIS and pgTAP, locally and in CI   | PostgreSQL licence and the extensions' own (01 §3)                                  | $0   |
| `busybox` (image)                              | 1.37.0, by digest in `images.lock`                                                                                           | the sidecar placeholders until B07 and B15              | GPL-2.0, used unmodified in local development only, never shipped (09 A3)           | $0   |
| splinter (SQL)                                 | commit `fccca4b`, SHA-256 in `tools/checks/advisors.ts`                                                                      | `pnpm db:advisors`                                      | none stated: fetched at run time, never copied (`security/licence-exceptions.yaml`) | $0   |

## Amended Thu 22 Oct 2026 (B07)

B07 adds the Keycloak realm `usj-dev` (01 §8.2) and its claim test. The claims contract is a JSON Schema
(`packages/test-fixtures/claims.schema.json`, as the B07 card names it), so the tests need a JSON Schema
validator; Ajv is the standard one, and it brings three small dependencies of its own (`fast-uri`,
`json-schema-traverse`, `require-from-string`; `fast-deep-equal` was already in the lockfile).

| Tool or image                        | Version (pinned)                                                                                                       | Used for                                                                                                       | Licence                                          | Cost |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ---- |
| `ajv` (a dev dependency of `tools/`) | 8.20.0, exact (published April 2026)                                                                                   | validating the identity claims against `claims.schema.json` (B07)                                              | MIT (`fast-uri` BSD-3-Clause; the other two MIT) | $0   |
| `quay.io/keycloak/keycloak` (image)  | 26.8.1, by digest in `images.lock`: the newest patch at least 7 days old (the design named 26.7.4; decisions log, B07) | the fictitious identity provider, locally and in CI (the `idp` job; from Fri 27 Nov 2026 the `db` job) (01 §3) | Apache-2.0 (01 §3.1)                             | $0   |

## Amended Tue 10 Nov 2026 (S0-163)

Dependabot no longer proposes routine version updates: every ecosystem in `.github/dependabot.yml` sets
`open-pull-requests-limit: 0`, and a test in `tools/ci/gate-wiring.test.ts` keeps it so. This replaces
"Dependabot (B02) proposes updates" in the Consequences and "Dependabot (B02b) proposes the Action updates"
in the B02a amendment.

- Routine updates are taken in one grouped dependency pass per milestone (before each gate: G-F, G-C, G-Q,
  each G-X, G-FREEZE), in its own PR, with the 7-day release age. Its branch is `deps/<gate, lower case>`
  (`deps/g-f`), its footer is `Step: <the gate's step id>` (`Step: B22` for G-F) and its record is
  `evidence/deps/<gate, lower case>.md` (design 09 §2.4).
- That pass updates the Action SHA pins and `infra/compose/images.lock` by hand; `tools/ci/versions.json`
  is bumped by hand, as before.
- Dependabot's security updates still open their pull requests and follow the step rules (S0-150). In
  practice they exist for the npm lockfiles only: GitHub raises none for a container image and none for an
  Action pinned by SHA. So the monthly advisory review (ADR 0005) also checks the container images of
  `infra/compose/images.lock` and the pinned Actions for security releases, and takes one that is a security
  fix at once, in a `deps/…` pull request.
- A major version still needs its own ADR line here. No tool, licence or cost changes.

## Amended Wed 2 Dec 2026 (deps)

The December advisory review (ADR 0005) moves the Keycloak image from 26.8.1 to 26.8.2, by digest in
`images.lock`: a security release past the 7-day age (decisions log, Wed 2 Dec 2026). This replaces "26.8.1"
in the B07 amendment's `quay.io/keycloak/keycloak` row. No tool, licence or cost changes.

The December advisory review (ADR 0005) found PostgreSQL 17.12's security release (12 Nov 2026; two of its
fixes are RLS bypasses). No 2.x CLI runs 17.12, so the CLI takes its major version. Both are past the 7-day
release age; the CLI's npm packages keep their GitHub Actions publisher and provenance (`trustPolicy:
no-downgrade` passes), and its dependencies (`jose`, `eciesjs`) are unchanged. v3's breaking changes need
nothing of ours (`[local_smtp]`, `project_id = "cousj"` and no `SUPABASE_*` variables were already so); a
later `db push` in `deploy-staging` (B16) must pass `--remote` and `--yes`.

| Tool or image                                  | Version (pinned)                                                                                                   | Used for                                                | Licence                                            | Cost |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | -------------------------------------------------- | ---- |
| `supabase` (npm dev dependency)                | 3.4.0, exact (published 24 Nov 2026); no install script (its platform binaries are optional dependencies)          | the local stack, `supabase test db`, `supabase db lint` | MIT                                                | $0   |
| `supabase/postgres` (the CLI's database image) | 17.12.0.002 (Docker Hub 19 Nov 2026), by digest in `infra/compose/images.lock`; `stack-parity` keeps the two equal | Postgres 17 with PostGIS and pgTAP, locally and in CI   | PostgreSQL licence and the extensions' own (01 §3) | $0   |

The CLI pins the tag of every other container of its local stack, so 3.4.0 moves them all, not only the
database (`supabase services -o json`, 2.122.0 then 3.4.0; the date is the tag's last push on Docker Hub, the
CLI pulls the same tags from `public.ecr.aws`). Each is past the 7-day age on Wed 2 Dec 2026:

- `supabase/postgres`: 17.11.0.006 → 17.12.0.002 (19 Nov 2026).
- `supabase/gotrue`: v2.197.0 → v2.198.0 (16 Nov 2026). It runs B09's `before_user_created` and
  `custom_access_token` hooks; `pnpm idp:test` passed on it (`keycloak/hooks.int.test.ts` signs in through
  both, live).
- `postgrest/postgrest`: v16.5 → v16.6 (16 Nov 2026).
- `supabase/realtime`: v2.147.1 → v2.177.1 (24 Nov 2026). `tools/realtime/tenant.ts` still sets private
  channels only, and `realtime/user-topic.int.test.ts` passed on it. But v2.177.1 no longer enforces the tenant's
  `max_joins_per_second` (upstream supabase/realtime #2651: the joins-per-second check is removed, a count kept for
  telemetry only); the column stays, so `tenant.ts` still writes it, to no effect, and no test of ours checks a join
  rate. `max_events_per_second` may follow upstream (#2675, #2676, #2686). The replacement control waits for the
  student (01 §12, as built; decisions log, Wed 2 Dec 2026).
- `supabase/storage-api`: v1.84.19 → v1.98.8 (24 Nov 2026).
- `supabase/edge-runtime`: v1.77.8 → v1.79.5 (24 Nov 2026). `pnpm int:test` passed on it (`push/dispatch.int.test.ts` calls
  `notify-dispatch` through `/functions/v1`).
- `supabase/postgres-meta`: v0.100.0 → v1.0.0 (24 Nov 2026), a major version. `pnpm db:types --check` matched:
  it generates the same types.
- `supabase/supavisor`: 2.9.13 → 2.10.1 (14 Nov 2026). Not started: `[db.pooler] enabled = false`.
- `supabase/studio`: 2026.10.19-sha-b375769 → 2026.11.23-sha-4a73166 (23 Nov 2026), local only.
- `supabase/logflare` stays 1.50.15 (not started: `-x vector,logflare`).

None of these is pinned by us (only `supabase/postgres` is in `images.lock`); they run only on the local stack
and in CI's `db` job (`supabase start -x vector,logflare,studio`), and none has a licence or cost of its own to add.

## Amended Wed 16 Dec 2026 (B02a, the lander App)

`/land` enqueued pull requests with the job's own `GITHUB_TOKEN`, and GitHub starts no workflow from that token's
events, so a merge group never got its `merge_group` run of `pr-checks` and left the queue on a timeout (#281). The
student chose a GitHub App (Wed 16 Dec 2026): `cousj-lander`, created and installed by the student on this repository
only, with contents and pull requests write and metadata read, and no workflows permission (a pull request that
changes a workflow file is still merged by the student). Its client id is the repository variable
`LAND_APP_CLIENT_ID` and its private key the secret `LAND_APP_PRIVATE_KEY`, both set by the student. In `land.yml`
only the merge step uses its token: the action below mints it only once `tools/ci/land.ts` has passed every guard,
for this repository and those two scopes, masks it in the log and revokes it when the job ends. Every read and every
refusal comment keeps the job's token, now `contents: read` and `pull-requests: write`. Unlike a `GITHUB_TOKEN` merge, a merge made with the App's token starts `push` workflows on `main`, as the merge queue's own merges already do: a workflow that must follow a landing (such as B16's `deploy-staging`) listens to `push` on `main`; listening to `land`'s completion as well would start it twice.

| Action                            | Version (pinned)                                                    | Used for                                                       | Licence | Cost |
| --------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------- | ------- | ---- |
| `actions/create-github-app-token` | v3.4.0 `f418cff3…` (the tag's commit, 18 Nov 2026; Node 24 runtime) | the lander App's short-lived token for `land.yml`'s merge step | MIT     | $0   |
| GitHub App `cousj-lander`         | —                                                                   | the identity that merges or enqueues for `/land`               | —       | $0   |

v3.4.0 was the newest non-beta release, past the 14-day age on Wed 16 Dec 2026 (`git ls-remote` of the
action's repository; v3.5.0-beta skipped). Its `client-id` input replaces the deprecated `app-id`.

## Amended Thu 24 Dec 2026 (deps G-Q)

The G-Q dependency pass moves the Keycloak image from 26.8.2 to 26.8.3, by digest in `images.lock`: the newest patch at
least 7 days old (26.8.4 is from 23 Dec). This replaces "26.8.2" in the 2 Dec amendment. No tool, licence or cost changes.
