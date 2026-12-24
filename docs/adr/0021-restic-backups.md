# ADR 0021: encrypted staging backups with restic, to Azure Blob (B17)

- **Status:** accepted, Thu 17 Dec 2026 (Claude, technical; the destination is the student's own Azure for Students
  storage, which CLAUDE.md allows as the one off-site copy)
- **Step:** B17 part 1: `backup.sh`; part 2: `restore.sh` and `restore-drill.sh`. The watchdog
  and the error-tracking cleanup are other pull requests of B17. **Design:** 01 §3, §13, AR-3; 08 §23

## Decision

1. **restic 0.19.1, as a container pinned by digest.** `infra/compose/images.lock` pins the multi-architecture index
   (`restic/restic:0.19.1@sha256:1366…`, amd64 and arm64 both present, read from the registry on 17 Dec 2026), so
   the Google Cloud host and a later ARM host share one pin. The scripts `docker run` it read-only with every
   capability dropped (`DAC_READ_SEARCH` only, to read the storage files), `no-new-privileges` and a fixed
   `--hostname` (`cousj-<APP_ENV>`) so all snapshots form one group.

   | Dependency                                                             | Version | Used for                                              | Licence             | Cost                                                                                                                         |
   | ---------------------------------------------------------------------- | ------- | ----------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
   | restic (container, no code in our bundles)                             | 0.19.1  | client-side AES-256 encrypted, deduplicated snapshots | BSD-2-Clause        | $0                                                                                                                           |
   | Azure Blob Storage, cool LRS (the student's Azure for Students credit) | n/a     | the off-site repository `cousj-backups`               | proprietary service | under US$0.05 a month for about 5 GB (US$0.01 per GB, 01 §13.1); no card; a used-up credit disables the account, never bills |

2. **The credential is a container-scoped SAS; no Entra object exists.** The subscription sits in USJ's tenant, so only a
   storage account is used. `AZURE_ACCOUNT_SAS` (one container, signed with the account key, expiry after 18 Jan 2027)
   is preferred; `AZURE_ACCOUNT_KEY` is the fallback. When both are set only the SAS reaches restic, which would
   otherwise take the key first (restic 0.19.1 `azure.go`). No Google bucket copy: Azure is already off the Google
   host, and the trial ends 28 Feb 2027. The settings are read with `env_get`, checked for shape (messages name the
   variable, never a value) and given to the container as `-e NAME` with no value: none is on a command line or in a
   script log. The Docker daemon holds them in the container's environment while it runs (root can read them there,
   and in the file).
3. **What a backup holds.** `pg_dump -Fc --create` of `postgres`, `pg_dumpall --globals-only` (roles; their password
   hashes make the repository's encryption the only protection), a manifest, and `data/storage` without the `exports` bucket (amended Wed 23 Dec 2026: an export file is deleted after 24 hours, 01 §11, and a snapshot lives about 28 days). The manifest has the
   migration count and newest version, and for each of our, Auth's and Storage's tables the lowest and highest row
   count seen while the dump ran (counted before and after it).
4. **Order and retention.** Dump, verify with `pg_restore --list`, manifest, `restic backup`, then 7 daily and 4 weekly
   snapshots (about 28 days, so a deleted account leaves staging backups within the 30 days of 01 §13.1) with `--prune`, on Sundays `restic check --read-data-subset=5%`, and only then
   `backup_ok`: a failed prune or check leaves it stale. `restic init` runs only on restic's exit code 10 (no
   repository); any other failure stops with a message. No monthly snapshots: the first draft kept 3 (about 90 days), which
   contradicted the 30 days of 01 §13.1; on the student's instruction (Thu 17 Dec 2026, via the PC manager) the backup
   follows the 30 days, and the privacy text is unchanged. Production's retention is settled with USJ's legal service.
5. **Restore never touches the live database by default.** `restore.sh` restores into a new scratch database
   (`restore_<time>`); a name outside that shape, including `postgres`, is refused. The scratch restore leaves out
   pg_cron's entries, which that extension accepts only in the database named by `cron.database_name` (shown on
   Postgres 17.12). `--live` is the disaster path: the phrase `restore live <snapshot>` typed on standard input,
   a dump of the live database to `backups/pre-restore/` first, then `DROP DATABASE postgres WITH (FORCE)` from
   `template1` and `pg_restore --create`, which also brings back the database-level settings (`app.env`). This
   differs from 01 §13.2, which restored into a new Compose project: that design needed a second stack on a host
   with 8 GB; a scratch database needs none. 01 §13.2 carries the dated note. `--live` takes `deploy.lock` as well as
   `backup.lock` (a deploy would otherwise migrate and start services under a database being replaced), and the restic
   output is searched for links before anything reads it.
6. **The drill** (`restore-drill.sh`) restores the latest snapshot into `restore_drill_<time>`, compares migrations and
   row counts with the manifest, runs the two database checks of `smoke.sh` that need no running stack (pg_net closed to
   members, Realtime private channels only), drops the scratch database whatever happens, and records the seconds in
   `backups/drill_ok` (the RTO evidence). It never opens a connection to `postgres`.
7. **Storage files and roles** (`restore.sh --storage`): the snapshot's `data/storage` is unpacked as a new folder
   `data/storage.restored-<time>` beside the live one (the same link refusal as the dump); with `--live` and the phrase
   `restore storage <snapshot>` the script stops every service but the database, moves the live folder to
   `data/storage.pre-restore-<time>` and the restored one into place, and puts the old one back if the second move fails (and says where the files are if that fails too). A snapshot's storage with a link, a special file, a set-user-ID file or a world-writable file is refused, and a mount point cannot be swapped.
   Before anything is restored it checks the room: `restic stats --mode restore-size` of the snapshot (its dump files are unpacked there too), a tenth more, 4 KiB for each file or folder (a small file costs a block) and 1 GiB for the database to grow must be free on the filesystem of `data/` (the work folder is there, beside the live database), and one free inode for each entry plus 100000, else it refuses with nothing changed. `latest` is resolved once, to a full id, by host and storage path, and that one snapshot is measured and restored. Only the storage restore asks; a database restore unpacks one dump file.
   The roles of `globals.sql` are only copied to `backups/restored-globals-<time>.sql` and never applied: their password
   hashes would replace the ones `.env` gives the roles, and a rebuilt host already has the roles from the database image.
8. **Not in this part:** the weekly CI run of the drill;
   `ops-health`'s read of `backup_ok`; `preflight.sh`'s backup-age rule; a pre-deploy call of `backup.sh`; the replay of
   account deletions after a restore (01 §13.1), a runbook step until the domain routine exists.

## Verified, and not

Run on 17 Dec 2026 in the cloud VM with the pinned restic image and the pinned `supabase/postgres:17.12.0.002`
image, through a throwaway `docker` wrapper that sent the Compose calls to a lone Postgres container and pointed
restic at a local repository (scripts unchanged): dump, manifest, snapshot, retention and `restic check`. That run
predates the SAS, the exit-10 check and the join fix, which the stub tests cover. Part 2 was run the same way: a drill
(all five checks), a scratch restore (rows back), and `--live` (data and `app.env` back; a wrong phrase changed nothing).
**Not run:** the Azure backend and a container SAS (no Azure access in the cloud: the student's first backup and drill are the
proof), the real stack's `pg_cron`, `pg_net` and Realtime objects, the timers.

## Consequences

- One new container image (restic, BSD-2-Clause) and five names in `infra/compose/.env.example`.
- A lost `RESTIC_PASSWORD` means unreadable backups: the runbook keeps a second copy in the password manager.
- Row counts in the manifest are a range, not a point; a drill passes while writes happen during the dump.
