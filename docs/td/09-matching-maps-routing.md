# 09 · Matching, maps, routing, ETAs and Navigate

> Sources: design 04. Written at: B51 (core), B105 (complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The design is [design 04](../design/04-matching-maps-pricing.md). The largest difference today: **no deployed host runs a routing engine.** The code, a graph build tool, a compose service, the host's graph install and a workflow that builds and sends the graph are on main ([ADR 0024](../adr/0024-routing-engine-image.md)), but the repository records no run of that workflow and no graph on a host. `OSRM_URL` is empty in `infra/compose/staging.plain.env`, so until a graph is installed `trip-quote` takes its fallback and every route is a straight-line estimate (step B15).

## Areas and campuses

A trip has one campus and one direction (`to_campus` or `from_campus`). Campuses come from the `campuses` table. A pin must be in Lebanon and 1 to 100 km from the campus (`private.check_pin_area`, setting `trip.pin_distance_km`).

## Quotes, routes and ETAs

| Part             | As built                                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routing client   | `supabase/functions/_shared/osrm.ts`: `nearest` and `route`, one allowed origin, 2 s budget, one retry, no URL in any fault                                                  |
| Fallback         | straight-line legs when OSRM is unset or down (`_shared/geo.ts`, `fallbackLeg`); the answer is marked `estimated`                                                            |
| ETA model        | time-of-day factors, a stop dwell and holidays, in Asia/Beirut: `_shared/eta-model.ts` and `private.plan_stop_times`, kept equal by `packages/test-fixtures/golden/eta.json` |
| Traffic provider | the interface exists; only `none` is built (`_shared/traffic-provider.ts`, extra X2, step B64)                                                                               |
| Quote storage    | `svc.store_route_quote`; a client never sends a route, price or time it computed                                                                                             |
| Route cache      | `private.route_cache`, `svc.store_route`, `svc.read_route` exist; no function calls them yet                                                                                 |

The routing engine, as on main:

| Part         | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Image        | `osrm-backend` v26.9.0-debian, pinned by digest (`infra/compose/images.lock`)                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Graph build  | `pnpm osrm:build` (`tools/osrm/build.ts`, tests in `build.test.ts`): Geofabrik's Lebanon extract, MD5 check, extract, partition and customise, a trial load, then `.osrm/current/`                                                                                                                                                                                                                                                                                                                               |
| Service      | `osrm` in both compose files, behind the `routing` profile; no published port; errors only in its log                                                                                                                                                                                                                                                                                                                                                                                                            |
| Local use    | optional: `pnpm dev:routing` after the build, with `OSRM_URL=http://osrm:5000` in `supabase/functions/.env`                                                                                                                                                                                                                                                                                                                                                                                                      |
| Host install | `deploy.sh mapdata graph <date> <sha256>`: takes the built graph as one tar over the deploy key, installs it, restarts `osrm`, asks it for one route and records `route.osrm_dataset_version`; if it fails, the last recorded one is put back, or routing goes off if there is none (`tools/checks/host-mapdata.test.ts`). While a graph is there the deploy turns the `routing` profile on and sets `OSRM_URL` (`infra/scripts/lib/common.sh`)                                                                  |
| Callers      | `trip-quote`, `eta-live`, and the liveness probe of `ops-health`                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Workflow     | `.github/workflows/route-data.yml` (4th of each month, or by hand): builds the graph, asks it two golden routes and the 12 routes of `golden/routes.json` (each within 10 % of its recorded distance), and checks every campus is near a road and reachable (`tools/osrm/check.ts`, `check.test.ts`), reports its size, packs it. It sends it to staging only while the repository variable `ROUTE_DATA_SEND` is `on` (`tools/ci/route-data.test.ts`). A staging deploy that meets the upload's lock tries again |

The `route-retry` job (every ten minutes) wakes the route recompute sweep while a trip's route needs one (step B36). The repository records no run of the container on a host; [ADR 0024](../adr/0024-routing-engine-image.md), "What is not proven", lists what was not proven when it was written. CI does not run OSRM.

Live ETAs (step B38b): the `eta-live` function returns the drive time and stop kind of each leg, the hour's traffic factor and the pickup dwell to the driver of an active live session (`supabase/functions/eta-live/handler.ts`, `handler.test.ts`). While sharing, the driver's app calls it every 60 s or 500 m and broadcasts the arrival times (`apps/mobile/src/features/live/live-eta.ts`, `live-eta.test.ts`); the passenger's trip-day screen shows them as a live pickup range and "Running late" (`PassengerDayScreen.tsx`); other screens keep planned times. With no route server running it answers `route_unavailable` and no times are sent.

## Search and ranking

`public.search_trips` is SQL only (latest form: `supabase/migrations/20261222270000_b29_series_weekdays.sql`). It returns at most `match.max_results` (20) trips that:

- are scheduled, to or from the chosen active campus, and still open to requests;
- fit the needed time within `match.time_window_min` (30 minutes): latest arrival to campus, departure from campus;
- have a free seat and a route within `match.corridor_radius_m` (3000 m) of the pin, also after the stop circles are cut out;
- are not the member's own, not blocked either way, from an active driver, with no pending or accepted request already.

Ranking is by estimated detour, then time difference, then departure. The detour is an estimate from the straight distance to the visible route (`2 × distance × 1.4 / 8.33` seconds), not a routed insertion.

The app searches through the `search-trips` Edge Function and reads the RPC itself if the function cannot answer (`packages/api-client/src/search.ts`). The function runs `search_trips` with the member's token, asks `trip-quote` to refine the first ten rows, and ranks by the detour in whole buckets, then time difference, departure and trip id (`supabase/functions/search-trips/rank.ts`, `rank.test.ts`). A candidate missing from a refined answer is dropped, and rows past the first ten keep their order. If the refine gives nothing usable, the rows come back as `search_trips` gave them (`estimates_only`).

Not built yet (step B30): the served refine mode. The calculation exists (`trip-quote/refine.ts`, `refine.test.ts`), but `trip-quote` does not serve it yet, so every search is `estimates_only` today. The "Detour estimated" caption is not built either. A routed insertion is computed when the driver quotes one request (`trip-quote` mode `insert`, `insert.ts`). No timing of the function on a host is recorded.

## What a searcher sees

The line is returned only outside every pickup or drop-off circle, the fraction along the route is measured on that visible line, and stops follow `visibility.stops_before_acceptance`. No driver id and no stop owner is returned.

## Map

MapLibre React Native with a bundled style (`apps/mobile/src/map/`, [ADR 0015](../adr/0015-map-library.md)). The tile, glyph and sprite hosts come from the public config (`map.tiles_source`, `map.tiles_url`, `map.glyphs_url`, `map.sprite_url`). `self` uses our own files; `openfreemap` is an admin-chosen fallback that sends the member's address and map area to a third party; anything else draws no map.

`pnpm tiles:build` makes a Lebanon PMTiles archive, glyphs and sprite ([ADR 0016](../adr/0016-map-tiles-pipeline.md)). The workflow `.github/workflows/map-data.yml` builds them monthly and sends them to the staging host (`deploy.sh mapdata`). The repository holds no record of tiles served by staging. Map behaviour on devices is as recorded in step records only.

Address search (geocoding) is not part of the app: a member moves the pin or picks a listed place (`list_places`).

## Navigate

CoUSJ builds no turn-by-turn navigation. `apps/mobile/src/features/trip/navigate.ts` hands the remaining stops to another app:

| App                     | What it gets                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| Google Maps             | destination and up to 9 waypoints (3 in a browser); a longer list continues on the next tap |
| Waze                    | the next stop only                                                                          |
| Other map app (Android) | the next stop, as a `geo:` link                                                             |

Only coordinates (5 decimals) leave the phone, never a label or a name (`features/trip/__tests__/navigate.test.ts`). The stops come from `get_navigation_stops`, for the driver only. The preferred app is remembered on the phone.

On the graph of 26 December 2026 (workflow run 51949025482): 286 MiB on disk; after the checks the server held 211 MiB of its 512 MiB; route p95 59 ms and `/table` (61 points) p95 130 ms on the build machine, not the host. Kaslik exit to CST is 20.3 km, Jounieh 21.7 km and Dora 9.7 km. It was installed on staging the same day (the run's send job: `graph 20261226 installed`); the server there was read at 198 MiB of 512 that day.
