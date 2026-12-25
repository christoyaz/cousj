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

`outbox-sweep`, `push-receipts` and `export-sweep` call a function of the stack. Their rows keep only the database's error code: `wake: 42501` means permission denied, so the database may not call `net.http_post`. `deploy.sh` gives that right at a deployment only from the release that carries the fix (B13a); deploying an older commit again does not give it back.

## Verification

The job's latest row in `private.job_runs` has no error; after its next scheduled runs `ops-health` is green (`cron_failed_24h` counts the last 24 hours).

## Rollback

A job's effects are forward only. Damaged data is restored ([backups](backups.md)).
