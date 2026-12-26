# 09 · Backups and restore

> Sources: design 01 §13.1 to §13.3; ADR 0021; `infra/scripts/backup.sh`, `restore.sh`, `restore-drill.sh`; the staging runbook `docs/runbooks/backups.md` (the commands, walked on staging). Written at: B52 (core draft: backups and restore as run on staging), B100 (the restore runbook), B108 (final; the DG rehearsal runs the restore drill). Updated Wed 23 Dec 2026 against `main`.

**Draft status.** This chapter describes the backups as built for staging (B17) and states, apart, what production adds by design. No restore time is quoted yet: the drill records it, and the figure goes in here once a drill has run on a real host (B108). A line marked UNVERIFIED has no run behind it.

## What is backed up

| Item              | Staging, as built                                                                                                      | Production, by design (STI's target)                                                                                                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The database      | A nightly `pg_dump -Fc` plus the roles file (`pg_dumpall --globals-only`), taken inside the `db` container             | Continuous WAL archiving with WAL-G (the aim: at most 5 minutes of data lost), a nightly base backup and a nightly logical dump. UNVERIFIED: whether the WAL-G binary ships in the database image is checked in the backup step. |
| The storage files | A nightly `restic` snapshot of `data/storage/`, without the data export files (they are deleted after 24 hours)        | The same, or the object store's own versioning.                                                                                                                                                                                  |
| Configuration     | Not backed up by the job. `/opt/cousj/.env` lives in the password manager; compose files and the realm file are in git | STI's secret vault.                                                                                                                                                                                                              |
| Never             | Live positions (the app never stores them), secrets in logs, TLS private keys (they are reissued)                      | The same.                                                                                                                                                                                                                        |

The database dump is checked with `pg_restore --list` before it is saved. A manifest of row-count ranges travels with each dump; the drill compares against it.

## Encryption, destination and retention

- **Encryption.** `restic` encrypts every snapshot (AES-256) with a repository password. **A lost password means every backup is unreadable:** keep it in two places, the host's `.env` and STI's password manager or vault.
- **Destination (staging).** An Azure Blob container, `cousj-backups`, in a storage account on the student's own Azure for Students subscription, reached with a container-scoped SAS token (or the account key as a fallback). No Microsoft Entra object is created for it. The target is off the host, so losing the host does not lose the backups.
- **Destination (production).** STI chooses the target (design 01 §5.5). The script as built accepts only an Azure Blob repository: `RESTIC_REPOSITORY` must look like `azure:<container>:/<path>`, with `AZURE_ACCOUNT_NAME` and one of `AZURE_ACCOUNT_SAS` or `AZURE_ACCOUNT_KEY` (`infra/scripts/lib/backup.sh`). Another target (restic supports several) needs a small change to that script, made in a pull request before go-live.
- **Retention.** Staging keeps 7 daily and 4 weekly snapshots, about 28 days, and prunes the rest. Production keeps 30 days of point-in-time recovery plus 12 monthly logical dumps, a period set with USJ's legal service (design 01 §13.1).
- **Deleted accounts and backups.** An account deleted today still exists in older backups until they rotate out: up to 30 days on staging, and the production period in the privacy notice. After a restore, the accounts deleted since the backup must be deleted again (see "After a restore"). USJ's own backup tapes (5 years, no single-record purge) are outside the CoUSJ backups; design 01 §13.1 says how to handle them if STI puts the VM on the tapes.

## The scripts

| Script                  | What it does                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backup.sh`             | Dump, verify, `restic backup`, apply the retention, and on Sundays check a 5 % sample of the repository. It writes `/opt/cousj/backups/backup_ok` last, so a stale time there means a step failed.                                    |
| `restore.sh <snapshot>` | Restores the database into a new scratch database beside the live one, to look inside. `--live` replaces the live database after a typed phrase and keeps a dump of the old one. `--storage` restores the storage files the same way. |
| `restore-drill.sh`      | Restores the latest snapshot into a scratch database, checks the migrations, the manifest's row counts and two of the smoke test's database checks, drops the scratch database and prints how long it took.                           |

The nightly backup and the monthly drill run from systemd timers that each deploy installs (`infra/systemd`; the maintenance calendar of chapter 15 will list them). The nightly run is at 00:30 UTC (02:30 in Beirut in winter, 03:30 in summer).

## Setting it up

The commands, in order, are in `docs/runbooks/backups.md` (written for staging; STI adapts the storage steps to its own target). In short:

1. Create the off-site storage and a credential limited to it.
2. Put the repository name and the credential into `/opt/cousj/.env` (chapter 03 lists the names). The script refuses a missing or badly shaped value and names the variable, never the value.
3. Run `backup.sh` once and check that it ends with `backup: done`.
4. Run `restore-drill.sh` once and note the time it prints: that is the restore-time evidence for the targets below.
5. Keep the timers on.

## Targets

| Target             | Staging                                                         | Production                          |
| ------------------ | --------------------------------------------------------------- | ----------------------------------- |
| Data loss (RPO)    | 24 hours (nightly), plus the dump taken before a deploy         | At most 5 minutes                   |
| Rebuild time (RTO) | At most 2 hours: rebuild the host from this guide, then restore | At most 4 hours                     |
| Proof              | The monthly drill and the DG rehearsal (a full host rebuild)    | STI's quarterly point-in-time drill |

These are design targets (design 01 §13.3). The measured times replace them here when B108 has run.

## Restoring

Always restore into something new first, and look before you replace.

1. **A look inside.** `sudo /opt/cousj/current/infra/scripts/restore.sh latest` (or a snapshot id) makes a scratch database and tells you its name. Check what you need, then drop it.
2. **Replace the live database** (a disaster, or a bad migration that the pre-deploy dump cannot fix): `restore.sh <snapshot> --live`, type the phrase it shows. **Before** `deploy.sh`, run the SQL block of `docs/runbooks/backups.md` ("Old data comes back with a restore"): it runs the retention job and every job that can queue a push, then cancels every unsent push, so that old pushes are not sent again after the deploy. Only then run `deploy.sh <sha of the current release>` to start everything. The script saves the live database to `/opt/cousj/backups/pre-restore/` first, and refuses while a deploy runs.
3. **The storage files.** `restore.sh <snapshot> --storage` unpacks them beside the live folder. With `--live` and its typed phrase it swaps the folder in and keeps the old one until you remove it. Do the database first, then the storage, from the same snapshot. If `--storage --live` fails and the message says `data/storage is MISSING`, move the saved folder back with `mv -T /opt/cousj/data/storage.pre-restore-<time> /opt/cousj/data/storage` **before** any `deploy.sh`, which would otherwise create an empty storage folder. The script also refuses, before it changes anything, a live `data/storage` that is a mount point (with `--live`), too little space or too few inodes, and a snapshot with a set-user-ID, set-group-ID or world-writable file. Older snapshots may hold data export files: delete any `exports` folder in the restored storage (`storage/*/*/exports`), so expired exports do not come back.
4. **The roles file.** `restore.sh <snapshot> --storage` copies it to `/opt/cousj/backups/restored-globals-<time>.sql` (a database restore alone does not copy it); it is mode 0600 and never applied: applying its password hashes could lock the services out of the database. Apply a single statement by hand only if a role is really missing.
5. **A rebuilt host.** Follow chapter 02 and chapter 03 (the new environment file must hold the same backup repository, the same Azure credentials and the same `RESTIC_PASSWORD` as the old one, or the snapshots cannot be read), deploy once (chapter 06a), then restore the database and the storage. **On staging, between the deploy and the restore,** run `sudo /opt/cousj/bin/demo-reset.sh staff-password`: the new Keycloak has the public password on the staff accounts, and the restored database gives them their roles back (the runbook, "A rebuilt host", says what to do if it was not run first).

If a `--live` restore fails, its message says which state it left: the database untouched (run `deploy.sh` to start the services again), or gone or partly restored (the copy from before is under `pre-restore/`; the runbook has the exact recovery commands).

### After a restore

Re-run the account deletions newer than the backup. The restored `audit_log` is the backup's own, so take the `account.deleted` entries newer than the snapshot from the copy saved in `backups/pre-restore/<time>.dump`, if it can be read, and STI's records of deletion requests. No restore script or administrator tool deletes those accounts again: the ten-minute job completes only members whose request is in the restored data (at least 7 days old), so the others must make the request again (from Delete my account in the app). This is a known gap.

## Verification

- `sudo cat /opt/cousj/backups/backup_ok` shows last night's time.
- `journalctl -u cousj-backup --since yesterday` shows a failed run's reason and holds no secret.
- The monthly drill ends with `drill: OK`, and its duration is recorded in `/opt/cousj/backups/drill_ok`.

## When it fails

- **"restic cannot open the repository":** a wrong repository password, an expired or wrong credential, a wrong container or bucket name, or no network. Fix the value in `/opt/cousj/.env` and run `backup.sh` again.
- **A stale `backup_ok`:** read the journal for the failed step; none of its messages holds a secret.
- **A drill `FAIL`:** the line names the check. The scratch database is dropped anyway. Do not rely on that backup until the cause is found; take a new one.

## Rollback

- Stop backups: `sudo systemctl disable --now cousj-backup.timer`. Nothing else changes. The next deployment installs the host's units again and runs `systemctl enable --now` on every one of them, so it switches the timer back on: disable it again after each deployment for as long as backups must stay off.
- Replace the credential: make a new one at the target, put it in `/opt/cousj/.env`, run `backup.sh`, then revoke the old one.
- Start a new repository (for a new password): empty the container and run `backup.sh`; the first run creates the repository.
