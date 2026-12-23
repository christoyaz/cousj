# backup-without-exports

The nightly backup leaves the data export files out (23 Dec 2026).

Notes as built:

- Found by content on main: `backup.sh` snapshots the whole of `data/storage/`, and the export files of the privacy centre live there (`data/storage/<GLOBAL_S3_BUCKET>/<tenant>/exports/<user>/<export>.zip/<version>`, read from storage-api v1.98.7's file backend). The app deletes an export 24 hours after it is made (01 §11), but a snapshot is kept for 7 days and 4 weeks, so a copy of a member's export could stay about 28 days.
- Fix: `restic backup --exclude '/data/storage/*/*/exports'`. Only the `exports` bucket matches: a folder named `exports` deeper down (inside another bucket) is kept.
- Proof with the pinned restic image (`images.lock`) on a fictitious tree: main's command put 2 of 2 export files in the snapshot; with the exclude, none, while the dump, a profile photo and a `chat-images/<user>/exports/` file stayed. `restic stats --mode restore-size` and the restore command of `restore.sh --storage` worked on that snapshot and brought back only the kept files. Not run on the staging host or against Azure.
- A restore: the database still holds the rows of exports; a ready export's file is gone, so the member asks again, once the daily limit allows (runbook `backups.md`). Snapshots taken before this change is deployed hold export files until retention drops them; staging holds fictitious data only.

## CHANGELOG

### Security

- B17: the nightly backup no longer keeps the data export files, which the app deletes after 24 hours.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B17  | Cloud thread (Claude Sonnet): checked that backups held the export files, left them out, proved it with restic. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                       | Recorded in full       |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Wed 23 Dec 2026 | B17 | Decided by Claude (technical): the `exports` bucket is not backed up, since a snapshot (about 28 days) would outlive the 24 hours an export is kept. After a restore a member asks for a new export if needed. | `docs/design/01` §13.1 |
