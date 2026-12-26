# 06c · Rollback

> Sources: design 09 §6.2 (items 2, 3 and 6) and §6.4; design 01 §5.4.5, §13.3; `infra/scripts/deploy.sh` (the `on_exit` rollback, `console-rollback`, the pre-deploy dump), `restore.sh`, `smoke.sh`; `docs/runbooks/backups.md`; chapters 06a, 06b, 07 and 09. Written at: B52 (core draft), B108 (final; the DG rehearsal runs one 06c rollback). Updated Thu 24 Dec 2026 against `main`.

**Draft status.** This chapter follows the scripts as merged. Nothing here has been run on a host by the author: a line marked UNVERIFIED has no run behind it, and one marked NOT BUILT describes something the design asks for that the repository does not contain. The DG rehearsal (B108) is what proves the chapter.

## The one rule behind this chapter

A release changes five things: the containers, the Edge Functions, the console, the host scripts, and the database. The first four can be put back. **The database cannot**: migrations are forward-only, and each one is committed as soon as it runs (chapter 06b). So a rollback is never "undo the migration". It is one of three moves, from the lightest:

1. **Put the previous code back** (the script does it by itself when a release fails).
2. **Fix forward**: a new commit, and where the database is wrong, a new migration.
3. **Restore the pre-deploy dump**: the database goes back to the moment before the release, and everything written since is lost.

Choose the lightest move that works. Move 3 is for damaged data, not for a bad screen.

## Move 1: the script puts the previous release back

If any step fails from the pre-deploy dump onward (a migration, a refused setting, the stack not becoming healthy, the smoke test), `deploy.sh` runs its rollback and ends with a failure. It, in order:

1. Puts the previous host scripts and timers back.
2. Puts the previous console back, if the new one was already installed.
3. Stages the previous release's Edge Functions, rebuilds its Caddy image, brings its stack up with `docker compose up -d --wait`, restarts PostgREST and the functions runtime, waits for health again, and runs the previous release's own `smoke.sh`. A failure before the dump (the fetch, the Compose version, preflight, the host files, the console build) changes nothing and rolls nothing back.

Read the end of the log (`~/deploy-<commit>.log` if you kept it, chapter 06b):

| The log says                                                                                                                                    | It means                                                                                    | You do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `the deploy of <sha> failed`, then `smoke: OK` of the old release                                                                               | The previous code runs again. Migrations that finished before the failure **stay applied**. | Find the cause in the log. Fix forward and deploy again (move 2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `the previous release fails its smoke test too: restore the dump`                                                                               | The previous code does not work with the database as it now is.                             | First read the `FAIL` lines. If the only ones are the console's, the database is not the fault: do not restore; run `console-rollback` and deploy again (staging runbook, step 15). Otherwise do not deploy again. Go to move 3, or fix forward with the smallest change that makes the old code work.                                                                                                                                                                                                                            |
| `the previous release did not come back healthy`                                                                                                | A container of the previous release did not start.                                          | Read `docker compose ps` and the failing container's log. Chapter 13 (incident response) applies.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `the previous functions could not be staged`, `the previous Caddy image did not build` or `PostgREST and the functions runtime did not restart` | One step of putting the previous release back failed; the script went on to the next.       | Read the lines after it: if the previous release still ends with `smoke: OK`, treat it as above; otherwise follow `the previous release fails its smoke test too`.                                                                                                                                                                                                                                                                                                                                                                |
| `no previous release: the stack is stopped, its data kept`                                                                                      | A first deployment failed. The data volumes are kept.                                       | Fix the cause (chapter 06a) and run the same command again. Nothing is wiped: the data and any migration that finished stay, the next run takes a new dump first and applies only the migrations still missing.                                                                                                                                                                                                                                                                                                                   |
| `could not all be restored` (host scripts) or `could not be put back` (console)                                                                 | That one part did not return.                                                               | For the console run `deploy.sh console-rollback` after reading the staging runbook, step 15 (if the deployment itself said `the console could not be installed and the previous one could not be put back: copy …/console-previous.new/. to …/console/ by hand`, do exactly that); if the message names the public pages (`the previous public pages could not be put back: copy …/www-previous/. to …/www/ by hand`), do that copy; the console rollback does not touch them; for the host scripts see "The host scripts" below. |

A migration that failed was rolled back by its own transaction, so a failure inside one migration leaves the database as it was before that migration, though earlier migrations of the same run stay.

The window to keep in mind: the previous code now runs against a database that may be one release ahead. This is why chapter 06b requires **expand, then contract**: the first release only adds, so the code of the release before it still works. A release that ignored the rule is the one that ends in the "fails its smoke test too" row.

## Move 2: fix forward

This is the default for a release that passed its smoke test and is wrong anyway (a bug, a bad screen, a wrong rule).

1. In the repository, make the fix as a new pull request on `main`. A bad change that cannot be fixed quickly is **reverted** by a new commit that undoes it (design 09 §2.8 lists `revert` among the commit types). Nobody rewrites history of `main`.
2. If a migration is wrong, **never edit it**: the repository refuses a changed merged migration. Write a new migration that corrects the schema or the data.
3. If the fix removes or renames something, keep to expand-then-contract (chapter 06b, rule 1).
4. Deploy the new commit with `deploy.sh <commit>` (chapter 06b's checklist). On staging the merge starts it by itself.
5. **Deploying an older commit is not a rollback of the database.** `deploy.sh` accepts a commit that is on `main`, including an older one, as long as it passes the current host-file, node-image and functions-tree checks (an older commit that predates them is refused, with nothing changed); it then runs the older code against the current database. This works only when the change in between followed expand-then-contract. The pre-deploy dump is not touched. Prefer the revert commit of step 1, which the CI has checked, over an old commit that no one has run against the new schema (UNVERIFIED: the script has no check that an older commit is compatible with the migrations already applied).

### The console alone

A console that is wrong but whose release is fine is put back by itself: `sudo /opt/cousj/bin/deploy.sh console-rollback` (on staging `ssh deploy@<host> console-rollback`). Run it again to go forward. It swaps the live console with the previous one, keeps the host's `config.js`, and touches nothing else (chapter 07). A console that needs a database function the running release lacks is a release problem: fix it forward.

### The host scripts

The scripts and units on the host change only after the smoke test; a failure after the swap puts the previous ones back with the release (chapter 06b). The five newest copies stay in `/opt/cousj/bin-releases/<commit>`. If the swap itself is damaged, `/opt/cousj/bin` is a link to one of those folders and the previous copy can be put back by pointing it there (UNVERIFIED: no runbook or run covers a hand swap).

## Move 3: restore the pre-deploy dump

Use this only when the data or the schema is damaged and a forward fix cannot repair it (a migration that dropped or rewrote the wrong rows, for example).

**What you lose.** The dump is the database as it was before the release started. A restore brings back that moment: every trip, request, message and account created since the release is gone, and the migrations the release added are no longer recorded as applied. The storage files (photos) are not in this dump. On production this is a decision for STI's owner of the service, taken with the incident lead (chapter 13). Staging holds fictitious data, and only the student resets it.

**Where the dump is.** `/opt/cousj/backups/pre-deploy/<time>-<commit>.dump`, mode 0600, a custom-format `pg_dump` of the `postgres` database. The five newest are kept, so each of the last five deployments has one. The name carries the commit the dump was taken **for** (the one being deployed), not the one running.

**The recipe.** No script restores a pre-deploy dump; `restore.sh` restores the nightly restic snapshots (chapter 09). The commands are the manual recipe of `docs/runbooks/backups.md`, adjusted for one difference: the pre-deploy dump was taken **without** `--create`, so the database must exist before `pg_restore` runs. **UNVERIFIED:** this exact sequence has not been run; walk it on staging first (the DG rehearsal does), and stop at the first command that does not behave as written.

1. Wait for any deployment to end (the lock stops two at once). Decide the commit that will run afterwards: the one the dump was taken for is the release that failed, so you will deploy the previous good commit or a fix.
2. Take a safety copy of the live database, as `restore.sh` does: with `compose` standing for `docker compose --project-name cousj --env-file /opt/cousj/.env -f /opt/cousj/current/infra/compose/docker-compose.yml`, run `compose exec -T db pg_dump -U supabase_admin -d postgres -Fc --create > /opt/cousj/backups/pre-restore/<time>.dump` (run everything here as root, since the environment file is root-only; make the folder first, and set the file's mode to 0600 afterwards, because a shell redirect does not).
3. Stop every service except `db`: list them with `compose config --services`, leave out `db`, and run `compose stop <those names>`.
4. Drop and recreate the database: `compose exec -T db psql -U supabase_admin -d template1 -c 'drop database postgres with (force)'`, then `... -c 'create database postgres'`. **What this loses:** a database made this way is not the old one. The dump has no `--create`, so database-level properties are not restored: the owner becomes `supabase_admin`, the database's access list is the default, and any `ALTER DATABASE … SET` value is gone. The four `app.*` settings that `deploy.sh` writes (chapter 05) come back at step 6; the `jwt_exp` setting that upstream's first-start script wrote is not re-applied by anything in this repository (UNVERIFIED what depends on it); `app.staff_mfa_required`, if STI had set it, is lost and falls back to its default, which is on.
5. Restore: `compose exec -T db pg_restore -U supabase_admin -d postgres --exit-on-error < /opt/cousj/backups/pre-deploy/<dump>`.
6. Start the stack with a **deploy of a commit that matches the restored schema**: `sudo /opt/cousj/bin/deploy.sh <previous good commit>`. It takes a fresh dump, applies any migration that is missing, and runs the smoke test. If it is the failed commit you redeploy, the same migrations run again and the failure may repeat.
7. Check the account deletions: a restored database may hold members who had asked for deletion after the dump. The replay of deletions is **NOT BUILT**: the deletion routine exists (`svc.delete_account`, audited as `account.deleted`), but nothing replays it. Take the `account.deleted` entries newer than the dump from the database you set aside, if it can be read, and STI's records of deletion requests, and see that those accounts are deleted again. No administrator tool does this yet: the ten-minute job completes only members whose request is in the restored data (at least 7 days old), so the others must make the request again (no app screen offers it yet).

If a step fails halfway, the database is gone or partial and the services are stopped. The safety copy of step 2 is the way back, and it **was** taken with `--create`: drop the database only (the first command of step 4 with `drop database if exists`, and not the `create database`), then `pg_restore -U supabase_admin -d template1 --create --exit-on-error` from the copy, as `backups.md` does.

**The nightly snapshot as the other source.** When there is no usable pre-deploy dump (it is older than the damage, or the host was rebuilt), `restore.sh <snapshot> --live` restores the database in one command, then leaves the other services stopped: run the SQL block of `docs/runbooks/backups.md` ("Old data comes back with a restore"), and only then start the stack with `deploy.sh` (chapter 09, "Restoring", item 2; for a rebuilt host, item 5). Restored pushes still waiting are cancelled by that block, as chapter 09 explains. Its data is up to a day old.

## App compatibility: `app.min_version` and `app.maintenance`

A rollback can leave the app talking to a backend that is older than the build in a member's hand. The design gives two public settings for that (design 09 §6.2 item 6, §6.4; chapter 06b): `app.min_version` (the oldest build that may continue; below it the app shows "Update required") and `app.maintenance` (the app shows the maintenance screen). The app reads both at start-up, and it reads them again at every start: a member who already has the app open is not interrupted until the next start.

- **How a value is changed.** On the console's App settings page, through the audited `admin_update_settings` (step B45, built): an administrator with MFA and a written reason. **It has not been used from a browser on a host:** no console sign-in has been run there (chapter 07, UNVERIFIED). Editing `app_settings` by hand in the database is not a supported route (design 09 §6.2 item 6; it bypasses the audit row). Until it is, a rollback cannot lean on either setting; an incident that needs the maintenance screen is a case for an exception recorded in the incident report (chapter 13).
- **What the app does without an answer.** A signed-in member whose phone is online but cannot read the settings sees "try again", not the app. **A phone that is offline and holds a saved account state opens the app without checking `app.min_version` or `app.maintenance` at all**: neither setting reaches an offline phone. A build whose version is not plain numbers counts as too old. Both come from the start-up logic of the mobile app (`boot-machine.ts`), tested by unit tests; no device run is claimed here.
- **After a rollback** that went back to code the current builds do not understand, the way to keep members out of a bad state is `app.min_version` (to force the update) or `app.maintenance`, once staff can sign in to the console. Until then, keep releases additive so a rollback never needs them.

## Verification

- The deployment log of the rollback or of the fix ends with `deployed <commit>` and `smoke: OK`.
- `readlink /opt/cousj/current` names the commit that now runs.
- `sudo /opt/cousj/current/infra/scripts/host-audit.sh` ends with `host-audit: OK`.
- A member signs in on a phone and sees Home; the console opens and the Overview page loads.
- `ops-health` (chapter 10) reports the release and no stale job.
- After move 3, a safety copy exists in `/opt/cousj/backups/pre-restore/`; keep it until the incident is closed.

## Rollback of the rollback

- Move 1 is undone by deploying again once the cause is fixed.
- A forward fix that makes things worse is reverted by the same method.
- `console-rollback` is undone by running it again.
- A restore (move 3) is undone only through the safety copy of step 2; take it before anything else.
