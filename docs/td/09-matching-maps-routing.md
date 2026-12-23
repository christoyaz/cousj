# 09 · Matching, maps, routing, ETAs and Navigate

> Sources: design 04. Written at: B51 (core), B105 (complete).
> Drafted Wed 23 Dec 2026 from main at 23cf21d; re-verified at the B105/B106 sign-off.

The design is [design 04](../design/04-matching-maps-pricing.md). The largest difference today: **no routing engine runs anywhere.** `infra/compose/docker-compose.dev.yml` has a placeholder for OSRM, the production compose file has no OSRM service, and `infra/osrm/` holds only a README. So `trip-quote` takes its fallback and every route is a straight-line estimate (step B15).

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

Not built yet (step B15): the OSRM graph build and service, golden routes, the `route-retry` job. Not built yet (step B38b): live ETAs and `eta-live`.

## Search and ranking

`public.search_trips` is SQL only (latest form: `supabase/migrations/20261222270000_b29_series_weekdays.sql`). It returns at most `match.max_results` (20) trips that:

- are scheduled, to or from the chosen active campus, and still open to requests;
- fit the needed time within `match.time_window_min` (30 minutes): latest arrival to campus, departure from campus;
- have a free seat and a route within `match.corridor_radius_m` (3000 m) of the pin, also after the stop circles are cut out;
- are not the member's own, not blocked either way, from an active driver, with no pending or accepted request already.

Ranking is by estimated detour, then time difference, then departure. The detour is an estimate from the straight distance to the visible route (`2 × distance × 1.4 / 8.33` seconds), not a routed insertion.

Not built yet (step B30): the routed refinement (`trip-quote` mode `refine`) with detour buckets and `match.max_detour_s`. A routed insertion is computed only when the driver quotes one request (`trip-quote` mode `insert`, `insert.ts`).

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

Only coordinates (5 decimals) leave the phone, never a label or a name. The stops come from `get_navigation_stops`, for the driver only. The preferred app is remembered on the phone.

TODO(docs): OSRM sizing, data refresh and golden route results, B15.
