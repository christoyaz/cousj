# Runbook RB-03: rotate a secret (B100)

**Never run:** no secret of a CoUSJ host has been rotated. Walk it once on staging and date the result here.

## Purpose

Replace a secret without locking the service out of itself. Names of variables only here: a value is never written in the repository, a message or a ticket.

## Trigger

- A secret is about to expire (the identity provider's client secret lasts 6 to 12 months; staging's backup SAS has a date).
- A secret may have been exposed. On any suspicion about the CI or the host, rotate everything that can be rotated at once, not one at a time (design 08 §17.2).

## Steps

1. Open [DG 11, "What each secret needs"](../dg/11-upgrades-patching-rotation.md#what-each-secret-needs) and find the secret's row (the two keys of the nightly jobs have none there: see [the demo reset](demo-reset.md) and [the log search](log-scan.md)). Read it to the end before touching anything: some secrets have **no** rotation today, and changing them by hand can lock the services out or make stored data unreadable.
2. Run `sudo /opt/cousj/current/infra/scripts/backup.sh` and see it end with `backup: done`. Skip this when the backup credential itself is what has expired, and run it right after step 5.
3. Make the new value where the row says. A random value comes from `gen-secrets.sh` (it prints to a terminal only). Put it in the password manager.
4. Edit `/opt/cousj/.env` as root. Never run `env-assemble.sh --force` on a running host: it replaces every secret.
5. `sudo /opt/cousj/current/infra/scripts/preflight.sh` prints `preflight: OK`.
6. Deploy the running commit again so the stack reads the file: `sudo /opt/cousj/bin/deploy.sh "$(basename "$(readlink -f /opt/cousj/current)")"`. `DUCKDNS_TOKEN` needs no deployment.
7. Check (below). Only then cancel the old value where it was made.
8. Write the date in the maintenance calendar's records.

A secret with no rotation today (the Supabase key set, the database passwords, the encryption keys) that has been exposed is treated as a rebuild of the stack from a restore ([DG 09](../dg/09-backups-and-restore.md)).

## Verification

The list of [DG 11, "After a rotation"](../dg/11-upgrades-patching-rotation.md#after-a-rotation): `preflight: OK` and `smoke: OK`; one real sign-in on a phone and on the console; one push arrives; `backup.sh` ran once with a new backup credential; the old value is cancelled; no `.env.replaced-*` copy is left on the host.

## Rollback

Before the old value is cancelled: put it back in `/opt/cousj/.env` and deploy the same commit again. After it is cancelled there is no way back: make another new value. The restic password is the exception that needs a new repository (`backups.md`).
