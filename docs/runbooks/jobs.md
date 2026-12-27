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

`outbox-sweep`, `push-receipts`, `export-sweep`, `media-sweep`, `route-retry` and `fuel-price-fetch` call a function of the stack. Their rows keep only the database's error code: `wake: 42501` means permission denied, so the database may not call `net.http_post`. `deploy.sh` gives that right at a deployment only from the release that carries the fix (B13a); deploying an older commit again does not give it back.

`fuel-price-fetch` reads IPT's page strictly and gives no table when the page is not exactly the shape it knows: the last price stays. The likeliest case is a week in which the cells beside a price hold something not seen on 26 Dec 2026 (the reader takes empty arrow cells, and a change only with its sign) or the page is redrawn. Then an admin enters that week's figures by hand (`admin_enter_fuel_price`), and the reader is fixed by a pull request.

`route-retry` (every ten minutes, at minute 8) wakes `trip-quote`'s recompute sweep while a future trip's route is stale, estimated or on an old map dataset. The database sees only that a wake was queued, never what the function answered (403, 500). The run's `rows` says what it woke for: `1` for estimated or old-dataset routes only (they wait for OSRM, so they stay candidates for as long as it is missing, as on a host with no routing engine), `2` when a stale route (a removed stop) that has stayed stale for over an hour, with no recompute quote stored in the last hour, was among them (a stop removed just now is a `1`, and a quote stored by the function shows it answered, even if the apply then dropped it); a wake normally clears a stale route, with an estimate when OSRM is down. A run with error `backlog` says that this run and each of the earlier runs of the last hour (at least five) woke for a stale route: the sweep is not clearing it. It is a failed run for `ops-health` for 24 hours (`cron_failed_24h`), even after the next clean run, and after about 30 minutes of backlog `cron_stale` names the job too (no success for three of its periods). Causes, most likely first: the wake is refused (the function's log shows `trip-quote: wake_bad_signature 403`: redeploy, which rewrites the Vault secret from the host's `INTERNAL_FUNCTIONS_SECRET`; `wake_stale 403`: the stamp is outside its window (more than 60 seconds old, or more than 5 seconds ahead of the host), so the clocks of the host and the database differ, or a wake was delivered late; `not_configured 500`: the function lacks its secret or URL; never print a secret to compare them), or the function fails before it stores a quote (`internal 500`, or `recompute 200` with `failed=` above 0). Limits: a route whose quote is stored but whose apply then fails or is dropped (a promise it would break, an overlap) is not flagged, because the stored quote shows the function answered; a route that goes stale under about two hours before departure leaves the candidates before it can be flagged; a backlog shows about two hours after a route went stale (an hour of staleness, then the earlier runs of the last hour have to be wakes for it too); any update of the trip (a renewal or an edit of its notes, say) restarts the hour, so a trip that keeps changing is not flagged; the flag needs a stale route, so a function that refuses while only estimated or old-dataset routes wait is not flagged; the sweep and this check see the 20 soonest candidates, so 20 sooner estimated trips hide a later stale one. To prove one real wake after a deploy: remove a rider from a test trip (or set a test trip's route stale); at the next run (minute 8, 18, 28 and so on) `select started_at, rows, error from private.job_runs where job = 'route-retry' order by started_at desc limit 3` shows a run with no error and `rows = 1` (a route stale for under an hour is a `1`; `2` comes only after an hour), and within a minute the function logs `trip-quote: recompute 200` (candidates, applied, dropped, skipped, failed) and the trip's route is `ready` or `estimated`; `rows = 0` is healthy when no route needs a recompute.

## Verification

The job's latest row in `private.job_runs` has no error; after its next scheduled runs `ops-health` is green (`cron_failed_24h` counts the last 24 hours).

## Rollback

A job's effects are forward only. Damaged data is restored ([backups](backups.md)).
