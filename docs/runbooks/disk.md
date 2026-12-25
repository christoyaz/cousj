# Runbook RB-DISK: disk space on the host (B100)

**Never run on staging.** The project runs no error-tracking server, so there is nothing of it to clean.

## Purpose

The disk does not fill up.

## Trigger

Weekly look; `ops-health` turns red above 80 % (measured by the nightly backup).

## Steps

1. `df -h /` and `sudo du -xsh /opt/cousj/* /var/lib/docker 2>/dev/null`.
2. `sudo docker system df`.
3. Remove build leftovers and untagged images only: `sudo docker builder prune -f` and `sudo docker image prune -f`.
4. Still full: find what grows. The scripts already keep a limited number of releases and pre-deploy dumps (5), the restic snapshots (7 daily, 4 weekly) and the container logs (10 MB, 5 files per service). Photos and exports are members' data: do not delete them by hand. A larger disk is the other answer.

**Never** run `docker system prune --volumes` or `docker image prune -a` on the host: the first can destroy data, the second removes the images a rollback needs.

## Verification

`df -h /` is below 80 %; `smoke: OK`. `ops-health` follows after the next backup, or after `backup.sh` by hand.

## Rollback

A removed build cache or untagged image is rebuilt or downloaded again at the next deployment.
