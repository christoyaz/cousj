# Runbook: the release checklist (B100)

**Never run:** no release has been made. The `release.yml` workflow of design 09 §5.8 is in the repository and has
never run.

## Purpose

Cut a tagged release: one version for the app, the console and the backend (design 09 §7.1). A tag deploys nothing: staging follows `main` (`deploy-staging`) until the `v1.0.0-rc.1` tag and is deployed only with the student's approval after it, and production is deployed by hand ([DG 06b](../dg/06b-routine-release.md)).

## Trigger

A gate tag or a patch release (the table of design 09 §7.1; [gate records](../gates/README.md)).

## Where the repository differs from the design

Settle what you can before the first tag.

- Before the first tag, **the student** sets up the environment `release`, its secrets and the repository variables
  that the head of `release.yml` names.
- `compose-smoke` runs weekly, by hand and on changes to itself, never on a tag: `release.yml` refuses a tag whose
  commit has no green run, so start it by hand first (step 5).
- The root `package.json` says `0.0.0`, and `apps/mobile/app.config.ts` has its own `version: '1.0.0'` instead of reading it (09 §7.1).
- `app.config.ts` does not read the `BUILD_NUMBER` of 09 §7.2.
- `eas-android-build` builds from `main` only, on Expo's servers, so it cannot build an older tag and is not the release-signed build of 09 §5.8.
- `pnpm docs:pdf` builds only the documents listed in `tools/docs/pdf.ts`: check that every deliverable is there.

## Steps

The tag, the approval and the publication are the student's. The assistant never creates a tag or a release, and never approves a run.

1. Check that the gate record `docs/gates/<gate>.md` is green (a patch release between gates has none).
2. Open the fold pull request (`pnpm docs:fold`) so that `CHANGELOG.md` holds every landed line.
3. Open the version-bump pull request `chore(release): vX.Y.Z`: the version in the root `package.json` (and in `app.config.ts` while it has its own), and the "Unreleased" lines moved under the new version. Merge it as any pull request.
4. Check that staging runs that commit: the `deploy-staging` run of the commit ends with `smoke: OK`. A skipped run (`STAGING_DEPLOY` not `on`) deploys nothing.

   Automatic staging deploys stop at the `v1.0.0-rc.1` tag ([09 §5.7](../design/09-engineering-workflow.md), as-built note; [DG 06b](../dg/06b-routine-release.md)). The workflow does not read tags and still starts on every push: the stop is the required reviewer that **the student** puts back on the `staging` environment at rc.1 ([ADR 0020](../adr/0020-staging-deploy-gate.md)). For any release after it, `v1.0.0` included, the release commit's own `deploy-staging` run waits for approval: **the student** first rejects any older waiting run, then approves that one ([staging-behind](staging-behind.md), "At rc.1"). Only if no run is waiting for that commit does **the student** start one by hand on `main` (Actions, Run workflow), with the commit's 40 characters (or empty while it is `main`'s head), and approve it.

5. Start `compose-smoke` by hand on `main` while its head is that commit, and wait for green.
6. **The student** creates the annotated tag on that commit and pushes it:

   ```sh
   git tag -a vX.Y.Z -m "CoUSJ vX.Y.Z" <40-hex commit>
   git push origin vX.Y.Z
   ```

7. **The student** approves the `sign` job of the `release` workflow, the only one that reads the signing key. The
   workflow builds the APK, the PDFs, the licence report, the SBOM and the security report, and ends in a draft
   release with them and the CHANGELOG section. If a download fails, **re-run failed jobs**.

## Verification

- The draft release: the APK installs and signs in on the borrowed phone, the PDFs open, and the SBOM and the security report are attached.
- **The student** publishes the release. The APK's SHA-256 then goes into `evidence/index.md`.

## Rollback

Not in design 09 §7.4. A draft that fails a check is not published; fix it on `main` and release a new patch version rather than moving a tag. For a bad deployment, see [DG 06c](../dg/06c-rollback.md).
