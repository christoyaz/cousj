# B17: restore drill on the local stack

Thu 24 Dec 2026, cloud session, local Supabase stack, code at a9ed22a (main 770b9b7, 171 migrations), restic 0.19.1 (the image
pinned in `infra/compose/images.lock`), a repository in a temporary folder, fictitious data. Command:
`pnpm db:reset`, then `pnpm drill:restore -- --replace-local-database`. It ended with exit status 0. The lines it
printed for the snapshot, the scripts' own drill and its checks:

```text
snapshot 4ed43c8c saved
PASS the latest snapshot restored into restore_drill_20261224002600
PASS the applied migrations match the manifest (171|20261222650000)
PASS 81 tables checked against the manifest
PASS pg_net is closed to anon and authenticated
PASS Realtime accepts private channels only
drill: OK (restored and checked in 4 seconds)
PASS backup.sh made a snapshot
PASS restore-drill.sh restored it into a scratch database
PASS restore.sh --live replaced the local database
PASS all 171 migrations are applied
PASS all 9 scheduled jobs are there and active (9)
PASS pg_net is closed to members
PASS Realtime accepts private channels only
PASS the audit chain holds over its 2 rows
PASS the unsent push came back with the restore, as it was in the backup
PASS expired data came back with the restore, as it was in the backup
PASS the runbook’s statements left no push to send again, also after the next tick
PASS the retention job removed it again
PASS every step of the retention job ran (none)
drill:restore: OK
```

Not proven by this run: the staging host, the Azure repository and its token, the timers, a restore of the storage
files, and the replay of account deletions (that routine is not built).
