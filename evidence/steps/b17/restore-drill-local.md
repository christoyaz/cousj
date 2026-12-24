# B17: restore drill on the local stack

Wed 23 Dec 2026, cloud session, local Supabase stack, code at cc78dbe (main 92a6cc7, 169 migrations), restic 0.19.1 (the image
pinned in `infra/compose/images.lock`), a repository in a temporary folder, fictitious data. Command:
`pnpm db:reset`, then `pnpm drill:restore -- --replace-local-database`. It ended with exit status 0. The lines it
printed for the snapshot, the scripts' own drill and its checks:

```text
snapshot 413ab2a3 saved
PASS the latest snapshot restored into restore_drill_20261224000536
PASS the applied migrations match the manifest (169|20261222610000)
PASS 81 tables checked against the manifest
PASS pg_net is closed to anon and authenticated
PASS Realtime accepts private channels only
drill: OK (restored and checked in 5 seconds)
PASS backup.sh made a snapshot
PASS restore-drill.sh restored it into a scratch database
PASS restore.sh --live replaced the local database
PASS all 169 migrations are applied
PASS all 9 scheduled jobs are there and active (9)
PASS pg_net is closed to members
PASS Realtime accepts private channels only
PASS the audit chain holds over its 4 rows
PASS expired data came back with the restore, as it was in the backup
PASS the retention job removed it again
PASS every step of the retention job ran (none)
drill:restore: OK
```

Not proven by this run: the staging host, the Azure repository and its token, the timers, a restore of the storage
files, and the replay of account deletions (that routine is not built).
