# Runbook RB-IR: incident (B100)

**Never run:** no walk on staging yet. The levers, what exists and what is not built are in [DG 13](../dg/13-incident-response.md); this page is the order of work and the commands. This is not legal advice.

## Purpose

Stop the harm, keep the evidence, tell who must be told, and repair.

## Trigger

Anything that puts members' data, the service's integrity or members' safety at risk. A failed deployment that rolled itself back is not one ([DG 06c](../dg/06c-rollback.md)).

## Steps

Start a written timeline now: what you saw and did, when (Beirut and UTC), and who.

1. **Triage.** What happened, since when, which data (`docs/data-inventory.yaml`), which environment.
2. **Contain.** Choose levers from the table in [DG 13, "Contain"](../dg/13-incident-response.md#2-contain). To take the service down and keep the database, as root with `compose` standing for the command in [this index](README.md#commands-on-the-host): `compose stop api-gw caddy`. The database's own jobs keep running and deleting. A lever that deploys (a rotation, a rollback) comes after step 3, because a deployment can replace containers and their logs.
3. **Preserve**, before any restart or prune, as root. Take the dump before the next 00:15 UTC (the nightly retention job deletes), and do not close a report that concerns the incident. On staging, first set the repository variable `STAGING_DEMO_RESET` to `off`: the nightly demo reset replaces the data at 22:17 UTC.
   - `install -d -m 700 /root/incident && cd /root/incident`
   - `for s in $(compose config --services); do compose logs --no-log-prefix "$s" > "$s.log" 2>&1; done`
   - if routing is installed: `docker logs cousj-osrm-1 > osrm.log 2>&1` (it may hold coordinates of failed requests: treat the copy as personal data)
   - `journalctl --since "<first sign>" > journal.log`
   - `(umask 077; compose exec -T db pg_dump -U supabase_admin -d postgres -Fc --create > database.dump)`
   - `compose exec -T db psql -U supabase_admin -d postgres -c 'select * from private.verify_audit_chain()'` (no row means the chain is intact).
4. **Notify.** STI and USJ's data controller at once. The design's benchmark is to tell affected members within 72 hours (design 08 §19.5). Draft the text; a person at STI or USJ sends it.
5. **Recover and learn.** Fix through a pull request with a regression test ([DG 06b](../dg/06b-routine-release.md)), restore if data was damaged ([backups](backups.md)), rotate what was exposed ([RB-03](rotation.md)), write the post-mortem within a week with no secret and no real personal data in it.

## Verification

The timeline, the log copies, the dump and the audit-chain result are stored with STI's incident records; the fix is deployed; `smoke: OK`; the [watchdog](uptime-probe.md) is green.

## Rollback

Reverse the containment: deploy the running commit again to start what was stopped, lift a member's sanction in the console, remove a firewall rule.
