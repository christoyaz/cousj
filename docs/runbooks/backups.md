# Runbook: encrypted backups of staging, and the restore drill (B17)

- **Purpose:** every night, the staging database and storage files go, encrypted, to the student's Azure for Students
  storage; once, and then monthly, a restore drill proves they can come back.
- **Trigger:** once after the first deploy (B16c); the drill again every month and after a restic or Postgres upgrade.
- **Who:** the student. Claude never signs in to Azure or the host, and never sees a value (CLAUDE.md hard limits).
- **Sources:** design 01 §13.1 to §13.3, AR-3; ADR 0021; `infra/scripts/backup.sh`, `restore.sh`, `restore-drill.sh`.
- **Needs first:** the staging host with a running stack (`docs/runbooks/staging-host.md`, then one successful
  deploy): the scripts dump the database through the `db` container.

## Steps

1. **A storage account, in the Azure for Students subscription.** In the Azure portal: Storage accounts, Create.
   Resource group: a new one called `cousj-backups-rg`. Name: 3 to 24 lower-case letters or digits, unique across
   Azure (for example `cousjbackups` and four digits). Region: a European one. Performance Standard, redundancy
   locally-redundant (LRS). On the Advanced tab choose the **Cool** access tier and turn **off** "Allow enabling
   anonymous access on individual containers". Create it. Nothing else is needed: no card, no billing change.
2. **A private container.** In the account: Data storage, Containers, New container, name `cousj-backups`, access
   level Private.
3. **The credential: a SAS token for that one container** (a storage account needs no Entra object for this). In the
   portal, open the container `cousj-backups`, then Settings, Shared access tokens. Signing method: **Account key**, signing key `key1`, stored access policy left empty
   (not "User delegation key", which needs Entra). Permissions: Read, Add, Create, Write, Delete, List. Expiry: 1 March
   2027 or later (the competition ends 18 January 2027). Allowed protocols: HTTPS only. Click "Generate SAS token and
   URL" and copy the **Blob SAS token** (the first box, `sp=…&sig=…`, not the URL). It goes only into the host file
   (step 5) and the password manager, never into GitHub, chat or the repository. If the SAS cannot be made, use the
   storage account's key instead (Security + networking, Access keys, Show, copy `key1`) and name it
   `AZURE_ACCOUNT_KEY` in step 5. Rotating the account key later also kills a SAS signed with it: make a new SAS.
4. **The restic password.** If the host's file was made by `env-assemble.sh` (staging-host runbook, step 11), the
   file already holds a fresh `RESTIC_PASSWORD`: read it once with `sudo grep ^RESTIC_PASSWORD= /opt/cousj/.env` and
   put its value into the password manager now. (A later rotation by hand: `sudo infra/scripts/gen-secrets.sh` prints
   a fresh `RESTIC_PASSWORD=…` line; a new password needs a new repository.) **A lost password means every backup is
   unreadable**, so the password manager is the second copy.
5. **The typed names in `/opt/cousj/.env`** (root-only file; one line each, no quotes, no spaces; `env-assemble.sh`
   leaves them blank): `RESTIC_REPOSITORY=azure:cousj-backups:/staging`, `AZURE_ACCOUNT_NAME=<the account's name>` and
   `AZURE_ACCOUNT_SAS=<the SAS token>` (or `AZURE_ACCOUNT_KEY=<key1>` instead of the SAS; when both are set the SAS is
   used). The script refuses a missing or badly shaped one, naming the variable only.
6. **The first backup.** `sudo /opt/cousj/current/infra/scripts/backup.sh`. It ends with `backup: done`; before that it
   prints `snapshot <id> saved`. In the Azure portal the container now holds `config`, `data`, `index`, `keys` and
   `snapshots` under `staging`. (The first run creates the repository; a later run only adds a snapshot.)
7. **One drill.** `sudo /opt/cousj/current/infra/scripts/restore-drill.sh`. It restores the latest snapshot into a
   scratch database, checks it against the manifest and drops it. It ends with `drill: OK (restored and checked in N
seconds)`; write N in the password manager's note for this entry (the restore time of 01 §13.3). Any `FAIL` line
   names the check; the scratch database is dropped anyway.
8. **The nightly timer.** As root, create two files and start the timer (00:30 UTC is 02:30 in Beirut in winter):

   ```
   sudo tee /etc/systemd/system/cousj-backup.service >/dev/null <<'UNIT'
   [Unit]
   Description=CoUSJ nightly encrypted backup
   Requires=docker.service
   After=docker.service

   [Service]
   Type=oneshot
   ExecStart=/opt/cousj/current/infra/scripts/backup.sh
   TimeoutStartSec=3h
   Nice=10
   UNIT
   sudo tee /etc/systemd/system/cousj-backup.timer >/dev/null <<'UNIT'
   [Unit]
   Description=CoUSJ nightly backup

   [Timer]
   OnCalendar=*-*-* 00:30:00 UTC
   Persistent=true

   [Install]
   WantedBy=timers.target
   UNIT
   sudo systemctl daemon-reload && sudo systemctl enable --now cousj-backup.timer
   ```

   (When the deploy later installs units of the same names itself, this step is replaced, not repeated.) Check with `systemctl list-timers cousj-backup.timer`.

## Verification

- `sudo cat /opt/cousj/backups/backup_ok` shows last night's time. The file is written last: only after restic
  saved the snapshot, applied the retention and, on Sundays, checked a sample. A stale time therefore means a failed
  step. `ops-health` reads a copy of it (and the disk use) from `/opt/cousj/data/status/`
  (`backup_ok` and `disk`) and, since the function cannot read a mounted file on this runtime, from the database
  (`private.host_status`, which the same job writes): a backup older than 26 hours or a disk
  above 80 % turns the watchdog red, and so does a host that has never made a backup, until the first one (`host_status` when
  nothing was reported at all).
  `journalctl -u cousj-backup --since yesterday` shows a failed run's reason, with no secret in it.
- Monthly: step 7 again (the deploy also installs a monthly drill timer once the scripts are on the host). Sundays, the job itself runs `restic check` on a 5 % sample.
- Retention is 7 daily and 4 weekly snapshots (about 28 days, inside the 30 days of design 01 §13.1); the job prunes them.

## Restoring

- **A look inside, or a drill by hand:** `sudo /opt/cousj/current/infra/scripts/restore.sh latest` (or a snapshot id,
  printed as `snapshot <id> saved` by each backup). It makes a scratch database `restore_<time>` beside the live
  one and tells you its name; drop it with `docker compose … exec db psql -U supabase_admin -d template1 -c "drop
database restore_<time>"` when done.
- **Replace the live database (a disaster, or a bad migration the pre-deploy dump cannot fix):**
  `sudo /opt/cousj/current/infra/scripts/restore.sh <snapshot id> --live`, then type the phrase it shows. It stops
  every service except the database, saves the live database to `/opt/cousj/backups/pre-restore/`, recreates it
  from the snapshot and tells you to deploy. Run `deploy.sh <sha of the current release>` to start everything, then
  replay the account deletions newer than the backup (01 §13.1; nothing replays them: the restored `audit_log` is the backup's and
  does not hold them: list them from the copy in `backups/pre-restore/<time>.dump`). It refuses while a deploy runs (nothing is changed); wait for the deploy, or stop it first.
  On staging the restored database holds its staff roles: see "A rebuilt host" below before restoring onto one.
- **Old data comes back with a restore.** A backup holds what was stored when it was taken, so rows that the
  nightly job has deleted since are back, and so is every push that was still waiting. The database's own scheduled
  jobs (`pg_cron`) start again at once and work on the old data; nothing leaves while the other services are stopped.
  After `--live` and before `deploy.sh`, run this (`compose` as below). It runs the retention job, then every job that
  can queue a push, so that whatever came due since the backup is queued now, and **last** it cancels every unsent
  push, so that none is sent again after the deploy (the messages stay in each member's inbox):

  ```bash
  compose exec -T db psql -U supabase_admin -d postgres <<'SQL'
  select private.job_privacy_retention(now());
  select private.job_trip_tick(now());
  select private.job_auto_close(now());
  select private.job_moderation_expiry(now());
  select private.job_materialise_series(now());
  update private.notification_outbox set status = 'cancelled', last_error = 'restored from a backup'
    where status in ('pending', 'sending', 'failed');
  SQL
  ```

  Read what it prints: an error must be explained before the deploy (a backup taken before 23 December 2026 has no
  retention job: that one error is expected, and the other statements still run; run the job after the deploy). Then
  `compose exec -T db psql -U supabase_admin -d postgres -c "select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1"`
  must show an empty error. Deploy right after: what comes due while the deploy runs is pushed as usual. Run the
  retention job once more after the deploy, which may bring newer steps. It removes only what has passed its period:
  accounts deleted since the backup are replayed by hand, as above.

- **A `--live` that failed:** the message says which state it left. If the database is "gone or only partly
  restored", everything but the database is stopped and the copy from before is
  `/opt/cousj/backups/pre-restore/<time>.dump`. In the compose project of the current release (`compose` below stands
  for `docker compose --project-name cousj --env-file /opt/cousj/.env -f
/opt/cousj/current/infra/compose/docker-compose.yml`), first remove what the failed restore left:
  `compose exec -T db psql -U supabase_admin -d template1 -c 'drop database if exists postgres with (force)'`, then
  `compose exec -T db pg_restore -U supabase_admin -d template1 --create --exit-on-error < that file` (the dump was
  made with `--create`), then `deploy.sh <sha of the current release>`. If it says the database was not touched,
  only `deploy.sh <sha>` is needed to start the services again.
- **The storage files:** `sudo /opt/cousj/current/infra/scripts/restore.sh <snapshot id> --storage` unpacks them into
  `/opt/cousj/data/storage.restored-<time>` and leaves the live folder alone (look inside, copy what you need).
  To replace the live files, add `--live` and type `restore storage <snapshot id>`: it stops every service except the
  database, moves the live folder to `storage.pre-restore-<time>`, puts the restored one in place and tells you to run
  `deploy.sh <sha of the current release>`. `data/storage` must be a plain folder (a mount point is refused before anything stops). Before it restores anything it asks restic for the size of the snapshot and refuses, changing nothing, when `data/` does not have that size (a tenth more, a block for each file, and 1 GiB for the database) and enough free inodes (the live database shares that disk); free space on the host, or an older snapshot, then. `latest` means the newest snapshot with storage files, and the script says which one it took. If the second move fails it puts the old folder back and says so; if that fails too it says `data/storage is MISSING` and names `storage.pre-restore-<time>`: `mv -T` it back to `data/storage` **before** running `deploy.sh`, which would otherwise start the services on an empty folder. A snapshot with a set-user-ID, set-group-ID or world-writable file in its storage is refused. Remove
  `storage.pre-restore-<time>` once the files are checked. A restore of the database and of the storage from one
  snapshot is two runs; do the database first.
  The data export files (the `exports` bucket) are in no snapshot taken after the release with this change is deployed:
  they live 24 hours. After a restore a member whose export was ready cannot download it and asks for a new one once the
  daily limit allows. Older snapshots may still hold export files until retention drops them (about 28 days): whenever
  the restored storage holds an `exports` folder (`storage/*/*/exports`), delete that folder, so expired exports do not
  come back.
- **The roles** (`globals.sql`): `--storage` copies the snapshot's file to `/opt/cousj/backups/restored-globals-<time>.sql`
  (mode 0600, the password hashes are in it) and applies nothing. A rebuilt host has the roles from the database image
  and the passwords from `.env`; applying the old hashes over them could lock the services out. Read the file, apply a
  single statement by hand only if a role is truly missing, and delete the copy afterwards.
- **A rebuilt host:** follow `staging-host.md`, put the same four names in the new `.env`, deploy once, then restore
  `--live`. On staging, between the deploy and the restore, run `sudo /opt/cousj/bin/demo-reset.sh staff-password`: the
  new Keycloak has the public password on the staff accounts, and the restored database gives them their roles back.
  The restore leaves Keycloak's own database alone, so the private password stays. If it was not run first, run it
  right after the next deploy, then a full `demo-reset.sh` (it replaces the restored data) if anyone could have signed
  in as staff in between: only that removes their console sessions and authenticators.

## The drill on the local stack

`pnpm drill:restore -- --replace-local-database` (Linux as root, a running local stack on this machine's Docker
socket; it **replaces the local
database**) runs `backup.sh`, `restore-drill.sh` and `restore.sh --live` as they are, against the local database and
a repository in a temporary folder, with fictitious settings. It then checks the replaced database: every migration
and scheduled job is there, pg_net is closed to members, Realtime is private only, the audit chain holds, an unsent push comes back and the statements above leave none to send, and a row
past its period comes back with the restore and is removed by the retention job. It proves the scripts and the dump,
not the host, Azure or the timers: the drill of step 7 is still needed there. If the live replacement fails or is
interrupted, the local database may be incomplete and the copy it saved goes with the temporary folder: run
`pnpm db:reset`. A run is recorded in
`evidence/steps/b17/restore-drill-local.md`.

## When it fails

- **See why:** `journalctl -u cousj-backup --since yesterday`. Each message names what failed; none holds a secret.
- **"restic cannot open the repository":** a wrong password or SAS, an expired SAS, or no network. Also check the container name in `RESTIC_REPOSITORY` (`cousj-backups`). Fix the value in
  `/opt/cousj/.env` and run step 6 again.

## Rollback

- Stop backups: `sudo systemctl disable --now cousj-backup.timer`. Nothing else changes.
- Replace the credential: make a new SAS (step 3) with the **other** signing key (key2 if the old one used key1),
  put it in `/opt/cousj/.env`, run step 6. Then rotate the old key in Azure (Security + networking, Access keys,
  Rotate key beside key1): the old SAS stops working (anything else that uses key1 stops too; nothing in CoUSJ does). A SAS made in the portal's Shared access tokens has no stored
  access policy, so there is none to delete; without a rotation it stays valid until its expiry.
- Delete everything: delete the container in Azure. A new first backup then starts a fresh repository.
