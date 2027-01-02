# 06b · Routine release

> Sources: design 09 §7.4 (the release checklist, `docs/runbooks/release.md`), §6.2, §6.4, §7.1; `infra/scripts/deploy.sh`, `smoke.sh`, `lib/host-install.sh`; the staging runbook `docs/runbooks/staging-host.md` (steps 14 and 15); `.github/workflows/deploy-staging.yml`; ADR 0020, 0023. Written at: B52 (core draft), B108 (final; the DG rehearsal runs one 06b release). Updated Fri 1 Jan 2027 against `main`.

**Draft status.** The deployment half of this chapter follows the scripts as merged. The tagged-release half (design 09 §7.4) rests on the `release.yml` workflow, which is in the repository and has never run; it says so where it matters. A line marked UNVERIFIED has no run behind it.

## What a release is

One release is one commit of `main`. The commit carries everything that changes: the database migrations, the Edge Functions, the console, and the host scripts and systemd units. `deploy.sh` puts the whole commit on the host in one run (chapter 06a, "What the deployment does"), so a routine release is the same command as the first deployment, on a host that already runs the previous commit.

- **Staging** is released automatically: every change that lands on `main` starts a `deploy-staging` run, one at a time (a run already going is never cancelled halfway; if several commits land while one runs, GitHub keeps only the newest waiting run, so an in-between commit can be skipped and the newest still deploys, which is harmless because a deployment carries the whole commit). It stays automatic until the project's first release candidate tag.
- **Production** is released by STI, by hand, with the same script, after the commit has run on staging (design 09 §6.2, item 2: local, CI, staging, production; a failure stops the chain at that step).

## Why a release can be rolled back but its database cannot

`deploy.sh` rolls the containers, functions, console and host scripts back to the previous release when a step fails. It does **not** roll the database back: migrations are forward-only and each one is committed as soon as it runs. After a failed deployment the previous code therefore runs against the new database. This is the whole reason for the rules below.

## The rules a release follows

1. **Expand, then contract.** A change that removes or renames something in the database ships in two releases. The first only adds (a new column, a new function, a new optional argument with a default) and keeps the old shape working; a later release, after no running code needs the old shape, removes it. A migration that merged is never edited (design 09 §6.2, item 2; the repository checks it).
2. **The app and the backend stay compatible.** The functions of the `public` schema are the contract between the app and the database. A change that removes a function or changes its arguments or result is meant to fail a check, `rpc-compat`, unless the same pull request raises `app.min_version` and carries a `BREAKING CHANGE:` line (design 09 §6.4). That check is not built yet (`tools/checks/` has no `rpc-compat.ts`; UNVERIFIED until it is), so today a reviewer checks it by hand. Prefer additive changes. Once a test build is in a juror's hands, breaking changes are not allowed at all.
3. **A migration is not edited after it is deployed.** If it is wrong, a new migration fixes it forward (chapter 06c).
4. **A new host script or unit goes in two commits.** The installed copy of `deploy.sh` decides what a release may carry. A new script, library file or unit name is added to the allow-lists of `lib/host-install.sh` in one commit, and the file itself in a later one. A release that carries a library or unit file outside the lists is refused before anything changes; a top-level script that is not on the list is not installed. A new copy of `deploy.sh` first runs on the deployment after the one that installed it.

## The release checklist (the operator)

Before:

- [ ] The commit is one that staging has already run, and its record is green (the gate record, `docs/gates/`, when the release is a gate).
- [ ] You read the commit's changes in `CHANGELOG.md` and the migrations it adds. Does any change remove something the running app still uses (rule 2)?
- [ ] A recent backup exists: `/opt/cousj/backups/backup_ok` is written last by `backup.sh`, so its time stamp is the time of the last good backup (chapter 09). The check of the backup's age inside `preflight.sh` is not built yet (UNVERIFIED how long ago is too long: chapter 09 says what the nightly timer does).
- [ ] The host has the room: at least 2.5 GB of available memory (the console build refuses below it) and disk for the new release, its dump and the console build (chapter 06a).
- [ ] Nobody else is deploying: the script takes a lock and stops with `another deploy is running`. A map or graph upload holds the same lock. A GitHub Actions run tries up to ten times in all, 60 seconds apart, only for that refusal.
- [ ] If the release carries a breaking change, decide the order: raise `app.min_version` only when the new build is available to members (see "Settings that tell the app" below).

Deploy:

```
sudo /opt/cousj/bin/deploy.sh <40-hex commit> 2>&1 | tee ~/deploy-<commit>.log
```

Keep the log: it is the record of the release. It holds no secret value. Deploying the commit that already runs is safe and does the work again: migrations already applied are skipped.

After:

- [ ] The log ends with `deployed <commit>` and the smoke test printed `smoke: OK` (chapter 06a lists its checks).
- [ ] `readlink /opt/cousj/current` names the commit.
- [ ] `sudo /opt/cousj/current/infra/scripts/host-audit.sh` still ends with `host-audit: OK`.
- [ ] Open the console and sign in (not yet run on any host, chapter 07); a member signs in on a phone and sees Home. For a release that changes a screen, walk that screen.
- [ ] Look at `ops-health` (chapter 10) a few minutes later: the version it reports is the release and no job is stale.
- [ ] For a tagged release, the steps of "Tagged releases" below.

If something is wrong, do not edit the host: go to chapter 06c.

## The parts of a release

| Part                | What happens                                                                                                                                                                                    | If it goes wrong                                                                                                                                                                                                                                        |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-deploy dump     | A custom-format dump of the database before anything changes, in `/opt/cousj/backups/pre-deploy/`; the five newest are kept.                                                                    | It is what chapter 06c restores from.                                                                                                                                                                                                                   |
| Migrations          | Applied in version order, each in its own transaction, recorded in `supabase_migrations.schema_migrations`. The environment settings and the Vault entries are re-applied from the host's file. | The failing migration is rolled back by its own transaction; earlier ones in the same run stay applied; the previous release is put back.                                                                                                               |
| Edge Functions      | The release's functions are staged beside upstream's router, its import map and the packages the functions import; the functions runtime is restarted at the end.                               | The previous release's functions are staged again.                                                                                                                                                                                                      |
| The stack           | `docker compose up -d --wait` with the release's compose files and image digests. Realtime's limits are set from `infra/realtime/tenant.json`.                                                  | The previous release's stack comes back, then its own smoke test runs.                                                                                                                                                                                  |
| The console         | Built on the host from the commit, after the preflight and before the database is touched; it goes live only after the smoke test, and the old one is kept for one step back (chapter 07).      | A failed build refuses the release with nothing changed. `console-rollback` swaps the live and the previous console (run it again to go forward): `sudo /opt/cousj/bin/deploy.sh console-rollback`, or on staging `ssh deploy@<host> console-rollback`. |
| Host scripts, units | Installed only after the smoke test, into a new folder `/opt/cousj/bin-releases/<commit>`, and made live by one rename of the `bin` link; the five newest folders are kept.                     | A failure after the swap puts the previous scripts and units back with the release.                                                                                                                                                                     |

## Settings that tell the app

Two public settings steer the app at start-up: `app.min_version` (the oldest build per platform that may continue; a build below it sees "Update required") and `app.maintenance` (a planned stop: the app shows the maintenance screen). Both are in `app_settings` and are read through `get_public_config()` (design 01 §6.1, class C4; design 05 M10).

- A deployment does not change them. The migration that creates them sets `app.min_version` to `0.0.0` for both platforms and `app.maintenance` to `false`.
- Design 09 §6.2 item 6 says a per-environment value is set by an administrator in the console through the audited `admin_update_settings`, never by a migration. The function and the App settings page are built (step B45): an administrator with MFA saves a value with a written reason, and the old and new value go to the audit log. **No console sign-in has been run on a host** (chapter 07), and no run of the call there is recorded (UNVERIFIED). Until it is, STI does not change these two values by hand in the database: raise the matter before a release that needs one, or record an exception in the go-live checklist (chapter 12).
- Design 09 §6.4 also says a change that breaks the app raises `app.min_version` in the same pull request. How that fits item 6 is not settled in the design (UNVERIFIED: settle it before B108).

## Tagged releases

Design 09 §7.1 and §7.4 describe a tagged release of the whole product: one version for the app, the console and the backend, kept in the root `package.json`. The steps are:

1. The gate record is green.
2. The version-bump pull request is merged, with its `CHANGELOG.md` section, and staging runs that commit.
3. The student creates and pushes the annotated tag. Tags are never created by a tool of this repository or by the AI assistant.
4. The student approves the `release` workflow, which builds the test build and the evidence.
5. The draft release is checked: the build installs and signs in on a borrowed phone, the PDFs open, the software bill of materials and the security report are attached.
6. The student publishes the release and records the build's checksum in `evidence/index.md`.

The `release.yml` workflow is in the repository and has never run. [The release runbook](../runbooks/release.md), never run, lists where the repository differs from the design. A tag does not deploy anything: the backend is released by `deploy.sh`, and the mobile builds are chapter 08.

## Verification

- The deployment log ends with `deployed <commit>` and `smoke: OK`.
- `readlink /opt/cousj/current` names the commit, and `sudo /opt/cousj/current/infra/scripts/host-audit.sh` ends with `host-audit: OK`.
- `ops-health` reports the release and no stale job.
- A pre-deploy dump of this release exists in `/opt/cousj/backups/pre-deploy/`.

## Rollback

See chapter 06c. In short: a release that fails its own smoke test is put back by the script; a release that passed but is wrong is fixed forward by a new commit and a new migration, or, for data damage, by restoring the pre-deploy dump; a bad console alone is put back with `console-rollback`.

## Pausing and replaying on staging

- To stop the automatic staging deployments, set the repository variable `STAGING_DEPLOY` to anything but `on`. Runs are then skipped; set it back to `on` to resume. A later push deploys the head of `main`; nothing is replayed.
- To deploy a particular older commit of `main`, start the `deploy-staging` workflow by hand and give the commit; the host refuses a commit that is not on `main`, and an older commit that predates the host-file, node-image and functions-tree checks of the current script (it says why and changes nothing).
- A deployment that waits for another one is queued (only the newest waiting run is kept); do not cancel a running one. A run that reaches the host while it is locked waits and retries, as above.
