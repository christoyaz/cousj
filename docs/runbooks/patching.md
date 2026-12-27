# Runbook RB-PATCH: operating system and images (B100)

**Never run as written.** The facts behind each step are in [DG 11, "Patching"](../dg/11-upgrades-patching-rotation.md#patching-rb-patch).

## Purpose

Take security fixes for the host and for the container images.

## Trigger

Monthly; at once for a serious security advisory. There is no weekly image scan yet: run `node tools/ci/fetch-tool.ts trivy && node tools/ci/trivy.ts` on Linux (ADR 0034) with the monthly reading of release notes.

## Steps

**Operating system**, outside 06:30 to 09:30 and 15:00 to 19:00 Beirut time:

1. `sudo /opt/cousj/current/infra/scripts/backup.sh`.
2. `sudo apt-get update && apt list --upgradable`, then `sudo apt-get upgrade`. An upgrade of Docker restarts every container.
3. If `/var/run/reboot-required` exists, `sudo reboot`.

**Images** (a pull request, not on the host):

1. Read the advisories of each image in `infra/compose/images.lock` and of the pinned Actions.
2. Change the tag and the index digest in **both** `images.lock` and `docker-compose.cousj.yml`, on a branch `deps/<topic>`.
3. Merge; staging deploys it. For production, STI deploys the same commit.

## Verification

`sudo docker compose -p cousj ps` shows the services up and healthy; `sudo /opt/cousj/current/infra/scripts/host-audit.sh` passes; `smoke: OK`; after an image change, read that service's log for an hour.

## Rollback

An image: revert the pull request (the deployment puts the old image back), or [DG 06c](../dg/06c-rollback.md). A system package: install the previous version with `apt-get install <package>=<version>`; a kernel: choose the previous one at boot.
