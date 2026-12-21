# ADR 0020: the staging deploy gate, automatic after every change to main until rc.1 (B16b)

- **Status:** accepted, Tue 15 Dec 2026 (the gate: the student's choice of Tue 15 Dec 2026; the rest:
  Claude's technical calls, logged here). Re-numbered 0020 and amended Thu 17 Dec 2026 (the lane wrote
  0019, which the live-location task took; the landing dispatch of item 1 was dropped, item 1 and 6).
- **Step:** B16b (deploy workflow, preflight and the deploy gate)
- **Design:** 01 §5.4.5; 09 §5.7; ADR 0017; BUILD-STEPS B16 (Q39)

## Context

Q39 (Thu 26 Nov 2026) planned a manual gate: deploys only from `main`, started by the student's GitHub
login with the commit typed in, and GitHub's own approval too. On Tue 15 Dec 2026 the student chose
automatic staging deploys after each change lands on `main`, until their rc.1 tag; catching a bad change is
Claude's job (checks before, a smoke test and a rollback after). Release (production) keeps the student's
approval click. Merges also come from the `land` workflow; since Wed 16 Dec 2026 it only enqueues the pull
request with the lander App's token, and the merge queue makes the merge, which GitHub records as a push to
`main` like any other.

## Decision

1. **`.github/workflows/deploy-staging.yml` runs on** a push to `main` (every landing is one: the merge
   queue's merge, or a merge clicked on GitHub) and on a manual dispatch (`main`'s head, or a given commit
   of `main`). `land.yml` is not changed and sends nothing: the first draft (15 Dec) had `land` send a
   `repository_dispatch` after its merge, because a merge made with the job's own token starts no push
   workflow. That no longer holds: `gh pr merge` now enqueues with the App's token, the queue merges later,
   and a dispatch sent at that moment would deploy `main` before the pull request was in it, then deploy
   again on the queue's push. That a queue's merge starts push workflows is GitHub's documented behaviour for
   merges not made with `GITHUB_TOKEN`; UNVERIFIED until the first landing after B16c, with the manual
   dispatch as the fallback. The job's guard names `christoyaz/cousj` (the repository moved on 16 Dec 2026;
   a stale name would skip every run silently, a test pins it), and `deploy.sh` fetches `main` from the same one.
2. **It is off until the host is ready:** the job runs only when the repository variable `STAGING_DEPLOY`
   is `on`. The student sets it at B16c, so no merge before then waits on an approval for a host that is
   not there.
3. **The safety net is on the host**, in `infra/scripts/deploy.sh` (ADR 0017): only a commit of `main`;
   `preflight.sh`; a pre-deploy dump; `smoke.sh`; the previous release back on any failure. The runner runs
   no repository code and no third-party action: it resolves one SHA and asks the host over SSH to deploy it.
4. **One key, one command.** The `staging` environment holds `STAGING_SSH_KEY`, `STAGING_HOST` and
   `STAGING_KNOWN_HOSTS` (the host key, pinned; `StrictHostKeyChecking=yes`). The key's `authorized_keys`
   line forces `sudo -n /opt/cousj/bin/deploy.sh`, and sudo allows that one script
   (`docs/runbooks/staging-host.md`). The environment allows the branch `main` only, so a copy of the
   workflow edited on another branch and dispatched there never gets these secrets; the job's
   `github.ref == 'refs/heads/main'` condition only keeps main's copy from deploying on another ref.
5. **One deploy at a time** (`concurrency`, never cancelled halfway). GitHub keeps one waiting run per group, so
   a rapid third landing replaces the waiting second run; the newest head is still deployed.
6. **No zizmor suppression.** No `workflow_run`, `pull_request_target` or `repository_dispatch` trigger
   (a test pins it), and the repository allows one inline zizmor suppression only
   (`tools/ci/gate-wiring.test.ts`). Anyone who may dispatch the workflow can already push branches; the
   most it does is redeploy a commit of `main`.
7. **The environment's required reviewer** stays until B16c's first deploy; then the student removes it
   (their choice of Tue 15 Dec 2026) and puts it back at rc.1. Release keeps its reviewer. The
   environment's branch rule (`main` only, item 4) stays throughout.
8. **`staging-e2e`** (the nightly reset key, 09 §5.7) is made with its first user, the staging demo reset
   (B23), not here: nothing uses it yet.

## Consequences

- Every change to `main` reaches staging within minutes once `STAGING_DEPLOY` is `on`, including docs-only
  changes (the deploy is idempotent; Realtime, Auth and the functions restart briefly).
- A failed deploy fails the run, and the host stays on the previous release.
- The environment file's line rule is `env_lint` (QG, #482), which the lane's weaker preflight loop gave way to.
