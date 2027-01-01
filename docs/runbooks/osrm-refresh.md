# Runbook RB-OSRM-REFRESH: a new routing graph (B100)

**Run once on staging:** the `route-data` workflow built a graph and sent it there on Sat 26 Dec 2026 ([run 51949025482](https://github.com/christoyaz/cousj/actions/runs/51949025482)). The steps by hand below have not been run.

## Purpose

Replace the routing graph with one built from a newer map extract of Lebanon, keeping the old one if the new one does not work.

## Trigger

Monthly (the workflow `route-data` runs on the 4th).

## Steps

1. A deployed release without the routing service makes the host refuse the graph: deploy first.
2. **With the variables `STAGING_DEPLOY` and `ROUTE_DATA_SEND` on**, run `route-data` (GitHub, Actions, Run workflow, on `main`): it builds, asks the golden routes, and sends the graph. A recorded distance off by more than 10 % (`FAILED <route>: …` in the summary) sends nothing and the old graph stays: check the roads of that route before changing any recorded figure. Turning the variable on is the owner's choice; check first that the host has the disk and memory the run's summary states.
3. **By hand**, on a machine with Docker and a checkout (not the host):
   - `node tools/osrm/build.ts --out .osrm`, then `node tools/osrm/check.ts --out .osrm` must pass;
   - `tar -cf graph.tar -C .osrm/current $(ls .osrm/current)` (at most 1.5 GiB); the date is the line in `.osrm/current/dataset.txt`;
   - on the host, as an administrator, with the tar copied there: `sudo /opt/cousj/bin/deploy.sh "mapdata graph <yyyymmdd> $(sha256sum graph.tar | cut -d' ' -f1)" < graph.tar`.

The host checks the tar, installs it beside the old graph, starts the service and asks it for one route. If none comes, it puts the previous graph back, or turns routing off when there is none.

## Verification

- The command ends with `graph <date> installed`; `/opt/cousj/mapdata.log` has the line.
- `ops-health` shows `osrm: true` ([DG 10](../dg/10-monitoring-and-alerting.md)).

## Rollback

- A graph that does not start is put back by the host itself.
- A graph that starts but gives bad routes: send the previous tar again with its own date (the same bytes are accepted), if you kept it. Otherwise turn routing off: delete the link `/opt/cousj/data/osrm/current`, deploy the running commit, then `sudo docker rm -f cousj-osrm-1`. Distances are then shown as estimated. Also move the bad graph's folder `/opt/cousj/data/osrm/<date>` out of that directory, or a later refresh that fails puts it back.
