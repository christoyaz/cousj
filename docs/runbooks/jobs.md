# Runbook RB-JOBS: a failed or stale scheduled job (B100)

The statements below were run on a local test stack. **Never run on staging.**

## Purpose

Find why a job of the database failed or stopped, run it again and see it succeed.

## Trigger

`ops-health` shows `cron_failed_24h` or `cron_stale`; overdue deletions; no push arriving.

The staging watchdog reads `ops-health` only if `ops-health` is named in its variable `STAGING_PROBES` ([watchdog](uptime-probe.md)). Without it, read it by hand ([DG 10](../dg/10-monitoring-and-alerting.md)).

## Steps

As root, with `psql` standing for `compose exec -T db psql -U supabase_admin -d postgres` ([this index](README.md#commands-on-the-host)).

1. What failed: `psql -c "select job, started_at, error from private.job_runs where error is not null order by id desc limit 20"`.
2. Runs that never reached the job: `psql -c "select j.jobname, d.start_time, d.status, d.return_message from cron.job_run_details d join cron.job j using (jobid) where d.status <> 'succeeded' order by d.start_time desc limit 20"`.
3. Is it scheduled: `psql -c "select jobname, schedule, active from cron.job order by 1"`.
4. Fix the cause (a code fix goes through a pull request).
5. Run it once: `psql -c "select private.job_<name>(now())"`, with the job's name and `_` for `-` (for `trip-tick`, `private.job_trip_tick`). Every job does in this run what it would do on schedule: `privacy-retention` and `complete-deletions` **delete data**.

`outbox-sweep`, `push-receipts`, `export-sweep` and `route-retry` call a function of the stack. Their rows keep only the database's error code: `wake: 42501` means permission denied, so the database may not call `net.http_post`. `deploy.sh` gives that right at a deployment only from the release that carries the fix (B13a); deploying an older commit again does not give it back.

`route-retry` (every ten minutes, at minute 8) wakes `trip-quote`'s recompute sweep while a future trip's route is stale, estimated or on an old map dataset. The database sees only that a wake was queued, never what the function answered (403, 500). The run's `rows` says what it woke for: `1` for estimated or old-dataset routes only (they wait for OSRM, so they stay candidates for as long as it is missing, as on a host with no routing engine), `2` when a stale route (a removed stop) was among them; a stale route is always cleared by a wake, with an estimate when OSRM is down. A run with error `backlog` says that this run and each of the earlier runs of the last hour (at least five) woke for a stale route: the sweep is not clearing it. Causes, most likely first: the wake is refused (the function's log shows `trip-quote: wake_bad_signature 403`, `wake_stale 403` or `not_configured 500`: redeploy, which rewrites the Vault secret from the host's `INTERNAL_FUNCTIONS_SECRET`; never print either secret to compare them), the function fails (`internal 500`), a quote that the apply keeps dropping (a promise it would break, an overlap), or a different stale route in each ten minutes (members removing riders all hour: harmless, one clean run clears it). Limits: a trip whose real quote was stored and then dropped is left out for 30 minutes and breaks the streak, and an error before the function stores anything is the case it sees. To prove one real wake after a deploy: remove a rider from a test trip (or set a test trip's route stale), then `select started_at, rows, error from private.job_runs where job = 'route-retry' order by started_at desc limit 3` shows `rows = 2` and no error, and within a minute the function logs `trip-quote: recompute 200` (candidates, applied, dropped, skipped, failed) and the trip's route is `ready` or `estimated`; `rows = 0` is healthy when no route needs a recompute.

## Verification

The job's latest row in `private.job_runs` has no error; after its next scheduled runs `ops-health` is green (`cron_failed_24h` counts the last 24 hours).

## Rollback

A job's effects are forward only. Damaged data is restored ([backups](backups.md)).
