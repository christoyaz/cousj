# Runbook RB-TILES-REFRESH: new map files (B100)

The `map-data` workflow has built and sent the files to staging once. **The change of the three map settings in the console, and a check on a phone, have never been done.**

## Purpose

Show a newer map: a new `lebanon-<date>.pmtiles` archive with its fonts and sprites.

## Trigger

Quarterly at least (the workflow `map-data` runs on the 3rd of each month).

## Steps

1. Send the files: run `map-data` (GitHub, Actions, Run workflow, on `main`), or by hand as in [the staging host runbook](staging-host.md): `tar -cf tiles.tar -C .tiles lebanon-<date>.pmtiles fonts sprites` after `pnpm tiles:build`, then `sudo /opt/cousj/bin/deploy.sh "mapdata tiles <date> $(sha256sum tiles.tar | cut -d' ' -f1)" < tiles.tar`.
2. The run prints the settings. In the console's **App settings** page, as an administrator with a reason, set `map.tiles_url` to `pmtiles://https://tiles.<domain>/lebanon-<date>.pmtiles`. `map.glyphs_url` and `map.sprite_url` are set once. No console sign-in has been run on a host yet.

## Verification

- `/opt/cousj/mapdata.log` has the line for the date.
- `curl -sI -H 'Range: bytes=0-6' https://tiles.<domain>/lebanon-<date>.pmtiles` answers 206.
- A phone on the staging build draws the map.

## Rollback

Set `map.tiles_url` back to the previous archive: the host keeps it, and the newest other one.
