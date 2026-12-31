# CoUSJ design, section 04: matching, maps, ETAs and traffic, live location, arrival detection, pricing

**Status:** design v1, Sun 27 Sep 2026, written before any code.
**Campus update, Fri 2 Oct 2026** (index log S0-18 to S0-33): v1 covers every USJ campus (S0-30), so matching, ranking, routes, caches, the geofence, ETAs, copy and examples are per campus (CST stays as an example); long legs to the regional campuses are sliced in the ETA model (§3.4); the map is style D, with our markers as symbol layers and the attribution above the sheet (§4.1, §4.2, S0-21); the map screens use the three-height sheet (§4.2, S0-32); a new §4.5 describes the Home map of layout A and its default camera (S0-31, S0-33); the pin check returns nearby places valid for the chosen campus (§3.3.6); pricing adds golden cases for longer trips (G11–G14, the formula unchanged); search results carry no role or faculty (S0-19, S0-20). New open questions OQ4-8 to OQ4-12 and alignment notes N14–N16.
**Cross-section fix, Fri 2 Oct 2026** (same campus update): the attribution is shown above the sheet at peek, half **and full** height (§4.1, S-MAP-1); the map layers use 07 §6.4's `cousj-*` ids and its placement, the route above the base style with `cousj-route-barrier` (§4.2, §4.5; Home adds `cousj-campus-clusters`); the "Where to?" list after the recent campuses (`get_my_recent_campuses()`) follows `campuses.sort` (§4.5); N14–N16 say what 02 applied, §6.1 drops the "whether null" clause, the places counts follow 02's seed (§3.3.5, §3.3.6) and OQ4-10 uses 02's district values. New open questions OQ4-13 to OQ4-15.
**Identity rules, Fri 2 Oct 2026 (S0-34..S0-37):** the search-trips driver object carries the earned mark as the boolean `verified` (02 §5.5, 03 DL-19; the per-member "USJ verified" of S0-19 is retired by S0-35), so §2.5's sample response and its ride-context note change, §2.6's passenger rows show the check when `verified` is true, and §2.10's privacy check covers the field; names stay full in rows ("Maya K." only on the map chips and the stop list, S0-34, already so in §4.2); faculty stays off cards (S0-36). The mark never affects ranking (§2.4 and §2.6 keep detour, then time fit). No new name.
**Verified as a milestone, Fri 2 Oct 2026 (S0-38):** the student clarified S0-35: the mark is a milestone kept for good (one completed ride, or one drive in which at least one passenger rode), stored once by section 02 (`profiles.verified_at`, set at the first qualifying completion, never cleared) and still sent as the boolean `verified`; §2.5's ride-context note no longer says it is computed at read time, and §2.6 cites S0-38. The mark still plays no part in the ranking. No new name.
**Section 2 round 2, Fri 2 Oct 2026 (S0-45..S0-47):** the map labels pass 4.5:1 on bare land and the white streets: style D's POI, water and transit names take the darker colours of tokens v1.5 while the POI icons stay faded (S0-45, §4.1; on the other fills the POI and transit names read 4.01–4.34 and 3.14 on water, 07 OQ-UI-22); our map chips (the time, request, live and campus name chips and the cluster chip) are images drawn on the phone in its own font, SF Pro on iOS and Roboto on Android, placed in symbol layers: time, request and live chips always draw and claim their space (base labels under them are dropped), campus name and cluster chips are their label's image and give way to every layer of ours above them, and only the base map's labels stay Noto Sans (S0-46, §4.2 `cousj-chips`; 07 §6.4 "Chip images" owns how); crowded campus pins cluster on the Home map, one navy pin with a count and the chip "3 campuses · CSM, CSH, CIS" that splits on zoom (S0-47, §4.5), with 07's ids and values (`cousj-campus-cluster`, `clusterRadius` 32, `clusterMaxZoom` 14; this section said `cousj-campus-clusters` and 40 px). OQ4-13 is settled; §4.2's campus row and "New names proposed" follow.
**Labels pass everywhere, Fri 2 Oct 2026 (S0-45, OQ-UI-22 settled):** the student's "darken, pass everywhere" holds on every fill: on tokens v1.6 the POI, transit and street names take one step darker (`#61656D`, `#52677E`, `#525761`; the water names `#3D5975` unchanged), so every base map label passes 4.5:1 on every fill it can sit on, the white halo not counted (lowest 4.52 to 4.56; a POI name over water, 3.64, is the one recorded case, 07 §3.2.5); §4.1 follows. Nothing in matching, routing or pricing changes.
**Addendum, Wed 7 Oct 2026 (ADD-TECH):** USJ now « fortement encourage » open source (`00-brief-addendum-2026-10-07.md`), so Navigate gains an Android-only **"Other app: next stop"** row that hands the next stop to any installed map app through the standard `geo:` intent, open-source ones included (§4.4, §4.4.1, §4.4.2, §4.4.3, New names). Nothing in matching, routing or pricing changes.
**Live location in the core, Thu 8 Oct 2026 (S0-58):** the student moved live location, arrival detection and the late-arrival marks from the extra X2 into the core (v1). The driver's live position is shared with the trip's booked passengers from **Start trip** until the trip ends, on every trip, to or from a campus, and accepting it is a **condition of offering rides** (§5.1, D4-10); there is no Stop or Pause button (§5.7). The campus geofence detector, the `geofence` arrival source, the late bands, the marks and the driver's 24 h contest are core (§6, D4-11, D4-12); only the refunds stay with the wallet extra X6, and there is no late-start penalty. The passenger's to-campus card leads with the **estimated pickup as a 4-minute range** (new §5.6.1, D4-17) and shows no detour (§2.5); the live message carries every remaining stop's ETA (payload `v: 2`, `eta.stops`, §5.4); no "≈" is shown anywhere in the app (§2.3, §3.4, §3.6.3, §3.8, §4.2, §4.3, §7.5, §7.8, §8.2). `features.live_location` stays as the core privacy kill switch (§5.2). X2 keeps only the traffic provider (§3.6, step T-1). Steps L-1, L-2 and A-1 are core (§10; BUILD-STEPS B38a, B38b, B38c). Positions are still never stored (PV-1).
**Map sheet and bottom bar, Sat 10 Oct 2026 (S0-66):** the student settled section 3, sub-section B, of the design review (the S3-MapSheet board; 05 §4.9 and 07 own the screens). On the five map screens (M17, M23, M26, M28, M36) the sheet and the bottom bar under it are one white slab, the bar below the sheet at every height; the peek fits its content (152 on both phones for the passenger's to-campus trip), half puts the sheet's top at mid-screen and full puts it under the back button and the attribution (§4.2); the attribution sits 8 above the sheet and 8 from the end edge, with the map controls above it (§4.1); the part of the map the camera treats as uncovered ends above the sheet and the bar (§4.2); the passenger's to-campus peek (M26, and M36 before pickup) opens with the trip card's two rows (§5.6.1, D4-17). Nothing in matching, routing or pricing changes.
**Precedence:** the brief (`00-brief-verbatim.md`) and its addendum (`00-brief-addendum-2026-10-07.md`, added Wed 7 Oct 2026) > `APP-CONCEPT.md` v2 > sections 02 (names) and 03 (RPC behaviour) > this section > `research/03, 04, 05, 08–12` and `PLAN.md` v4 (reference only; their week and hour structure is superseded).
**Scope:** how a passenger pin finds trips and a trip finds passenger pins; routing, stop insertion and ETAs; the traffic-provider adapter; the in-app map and the Navigate button; live location from T−15 to arrival; arrival detection at the campus geofence (every campus) and the late-arrival computation; the Home map (§4.5); the pricing engine and its data pipelines; the Impact USJ figures.
**Names.** After the integration pass of 27 Sep 2026 (`00-DESIGN-INDEX.md` §6), every data name here is section 02's: `trip_status` `scheduled` (+ `lapsed`), `stop_kind` `origin | pickup | dropoff | destination`, `price_mode` `auto | lowered | free`, `arrival_events.kind` (a text CHECK list), `arrival_source`, `arrival_flag`, `live_end_reason`, `trip_direction` `to_campus | from_campus`; money in `_minor` US cents; `route_quotes`, `route_cache`, `fx_rates`, `holidays`. RPC behaviour follows section 03 (`trip-quote`, `search-trips`, `search_trips`, `search_passenger_requests`, `svc.store_route_quote`, `svc.apply_route_recompute`, `start_trip`, `report_arrival`, `confirm_arrival`, `open_contest`, `get_navigation_stops`). §11 keeps the alignment notes as a record; each now says how it was settled. Anything new is in "New names proposed".
**Evidence tags:** **[V]** verified on a primary source (this session, 27 Sep 2026, or in the cited research file) · **[V-s]** verified on a secondary source · **[I]** our design choice or an inference · **[U]** unknown, settled by the named spike before code depends on it.
**UI language:** English only in v1. APP-CONCEPT's French labels map to i18n keys: « Naviguer » → `trip.navigate` "Navigate", « Arrivé » → `trip.arrived` "Arrived", « Bien arrivé(e) » → `trip.arrivedSafely` "I've arrived", « Absent » → `trip.absent` "Absent".

---

## 0. Decisions at a glance

| # | Topic | Decision | Tag |
|---|---|---|---|
| D4-1 | Candidate filter | SQL (`search_trips`) on the **stored current route line** of each scheduled occurrence: same campus and direction, time fit within ±30 min, a free seat, departure more than 15 min away (03 DL-11), not blocked, `ST_DWithin(route_line, pin, 3,000 m)` on `geography` with a GiST index | Core |
| D4-2 | Refinement | The top 10 candidates get an exact **best-insertion detour** from one batch `trip-quote` call (mode `refine`) that makes ONE OSRM `/table` request over public points (amended Wed 23 Dec 2026, §2.5); candidates above `match.max_detour_s` (20 min) drop out | Core |
| D4-3 | Ranking | Always **within one campus and one direction** (the campus picked in "Where to?"); extra detour in **2-minute buckets**, then time fit `\|Δt\|`, then departure time, then trip id (deterministic); at most 20 results | Core |
| D4-4 | Stops | A new stop is inserted at the best position (section 03 §3.7 winner rule) **without reordering accepted stops**; at most `seats_total` passenger stops; every stop change goes through a server-computed **route quote** | Core |
| D4-5 | Routing engine | Self-hosted **OSRM** v26.x (car profile, MLD, Geofabrik Lebanon extract, which already covers every USJ campus in Lebanon), private network only, request logging off; precomputed routes and caches are keyed per campus | P1 |
| D4-6 | Stored ETAs | OSRM free-flow leg durations × a **time-of-day factor table** (Asia/Beirut) + 60 s dwell per passenger stop; a leg longer than 45 min free-flow (the regional campuses) is factored in 15-min slices; recalibrated from our own trip events, per campus; this model is always on, free, and the only ETA ever stored | P1 |
| D4-7 | Traffic provider | **Primary: Mapbox Directions `driving-traffic`** (no card: 10,000 requests/month trial; 100,000/month free with a card [V]). **Fallback: the free model of D4-6, always.** Called only at moments a person starts (the publish or edit summary, a request or invite preview, the driver's **Start trip** at T−15), never stored, budget-capped. **Critic pass (28 Sep 2026): the periodic "live every 10 min" call was removed**: Mapbox Product Terms §1.9 allow queries only "in response to human user queries and human application interactions", and a timer is neither; it also sent the car's position to a third party and used most of the quota. Live ETAs use our own model and the observed pace (§5.6). Lebanese coverage is [U] until spike S-TRF-1; if absent, the provider stays `none`. Google (card, and no use next to a non-Google map), TomTom (no Lebanese live traffic) and HERE (payment method at sign-up) are rejected | X2 |
| D4-8 | Map | MapLibre React Native 11.4.0 [V]; the `cousj-light` style, which since 2 Oct 2026 is **map style D, "calmed Google-like"** (S0-21; section 07 §6: OpenFreeMap Liberty calmed, OpenMapTiles schema, English labels; it replaces the earlier Positron fork) bundled with the app; our markers are symbol layers above the base labels; the attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" always visible above the sheet; tiles **self-hosted** as a Lebanon PMTiles file in the same OpenMapTiles schema, built by Planetiler from the Geofabrik extract (section 01 §9.3, AR-6); the public OpenFreeMap tiles are an emergency fallback only | P1 |
| D4-9 | Navigate | Google Maps universal URL with **all remaining stops as waypoints** (up to 9 in the app, 3 in a mobile browser [V]); Waze **next stop only** (it has no waypoint parameter [V]) | Core |
| D4-10 | Live location | **Required on every trip, to or from a campus: a condition of offering rides** (S0-58, amended Thu 8 Oct 2026; until then required for to-campus trips only), consented at publish; the driver starts it by tapping **Start trip** from T−15, and it runs until the trip ends by the stop rules of §5.7 (no Stop or Pause button); Android foreground service, iOS When-In-Use and foreground only (no background mode, 08 L-2; amended Thu 17 Dec 2026, ADR 0019); **no `ACCESS_BACKGROUND_LOCATION`, no "Always"**; Realtime Broadcast on a private per-session topic; positions never stored | Core (B38a, S0-58; was X2) |
| D4-11 | Arrival | On-device detection inside the live task: campus polygon + 50 m (or a 300 m circle), fix accuracy ≤ 50 m, confirmed by a 60 s dwell (≤ 40 m drift) or 3 fixes over ≥ 30 s; the event carries the seconds since entry, so the server gets the **entry time**; `distanceInterval: 0` on both platforms | Core (B38c, S0-58; was X2) |
| D4-12 | Lateness | Section 03 §3.10: `late_by_s = A − latest_arrival_at`; ≤ 300 s `on_time`; 301–900 s `half` (50 % back + a mark); > 900 s `full` refund. `A` = the geofence entry, else the driver's tap, else `not_measured` (never the passenger's tap, DL-12); the refunds of the bands are X6 | Core (B38c, S0-58; was X2) |
| D4-13 | Price | `seat = max($1.00, floor_to_5¢(energy_cost ÷ (passengers + 0.5)))`, then the **legal ceiling** (a trip never collects more than base km × US$0.4616/km, from the French tax barème used for carpool cost-sharing [V]), then the driver's lower-only cap or free | X3 |
| D4-14 | Energy cost | Fuel and hybrid: base km × real-world L/100 km × approved 95-octane price × 1.14 in peak windows. EV: base km × real-world kWh/100 km × an admin-set electricity price (default the monthly official generator tariff, 48,241 LBP/kWh for August 2026 [V-s]) | X3 |
| D4-15 | Locking | `price_seen` on the request, `price_locked = min(seen, price at acceptance)`, `price_final = min(locked, price at the final roster)` (section 03 §2, DL-7) | X3 |
| D4-16 | Impact USJ | One source of truth: **litres (or kWh) avoided** per completed booking, from the passenger's own registered car or an 8.0 L/100 km default, minus the detour; CO₂ and money derive from it; frozen when the trip completes | X3 |
| D4-17 | Pickup range | (added Thu 8 Oct 2026, S0-58) The passenger's to-campus card shows the **estimated pickup as a 4-minute range**: centre = max(pickup ETA, `promised_at`), rounded to the whole minute, ± 2 min ("07:39–07:43 pickup"; *amended Fri 9 Oct 2026, S0-63:* written "07:39 – 07:43 pickup", an en dash with a thin space on each side, on one line, 07 §8; *amended Sat 10 Oct 2026, S0-65:* on the card the word "pickup" becomes a small "Pickup" label above the range, on one line with "Arrives by" at the other end, and the range and the time share one baseline under them, 07 §5.5; the M26 and M36 peek line keeps "07:39 – 07:43 pickup"; *amended Sat 10 Oct 2026, S0-66:* the M26 peek, and M36's before pickup, open with the card's two rows too, M36 after pickup open), planned before **Start trip** and live after it; "by 07:55" beside it is always the driver's fixed promise (`latest_arrival_at`; *amended Sat 10 Oct 2026, S0-64:* on the card the time stands under a small "Arrives by" label instead, the number unchanged, 07 §5.5; the M26 and M36 peek line keeps "by 07:55"; *amended Sat 10 Oct 2026, S0-66:* the M26 peek, and M36's before pickup, show the time under "Arrives by" too, §5.6.1); no "≈" anywhere (§5.6.1) | Core (B38b) |

---

## 1. Conventions used in this section

### 1.1 Units, types, coordinates
- Distances `integer` metres (`_m`), durations `integer` seconds (`_s`), money `bigint` US cents (`_minor`), Lebanese pounds `bigint` (`_lbp`), consumption `numeric(7,4)` (L/100 km or kWh/100 km), factors `numeric(5,3)` or `numeric(6,4)` (section 02 §1.2).
- Points `extensions.geography(Point,4326)`, route lines `geography(LineString,4326)`, the campus geofence `geography(Polygon,4326)`. Ordering along a route uses `ST_LineLocatePoint(route_line::geometry, point::geometry)`, because PostGIS 3.3 on the Supabase image has no geography overload [V, research 03 §5.3].
- Stored coordinates are rounded to 5 decimals (section 02 §1.2). Coordinates sent to OSRM and Mapbox are `lng,lat`; Google and Waze URLs take `lat,lng`.
- Every local-time rule (peak windows, time-of-day factors, holidays) is evaluated in `Asia/Beirut` (section 03 §1.5).

### 1.2 Privacy invariants (each has a test in §3.9, §5.9 or §6.6)
| # | Invariant |
|---|---|
| PV-1 | No live position is written to any table, log, queue or device storage. Only session metadata and arrival events with coarse buckets exist |
| PV-2 | No coordinate appears in a URL that any of our components logs: OSRM runs with request logging off and is reached only by Edge Functions; Caddy access logs are off for the OSRM route (research 09 §3.5 [V]) |
| PV-3 | Traffic-provider results are never persisted (Mapbox Product Terms §2.10.1 forbids it anyway [V]); only a usage row without coordinates or durations is stored |
| PV-4 | Only stop and pin coordinates rounded to 3 decimals (≈ 110 m) are sent to the traffic provider, never the car's live position (critic pass), with no user identifier; calls are made server-side with our key |
| PV-5 | Admins and moderators never see a live position (no staff branch on live topics, research 09 §3.2) |
| PV-6 | *(added Tue 8 Dec 2026, B30 part 1b, the student's Q33 of Tue 8 Dec 2026 and its council)* Before acceptance a searcher sees another rider's pickup or drop-off only as an area (08 V-9 as amended): the cell it falls in, 0.0037° × 0.0045° in a busy town (at least 410 m a side) or 0.0074° × 0.0090° elsewhere (at least 820 m), which always holds a 200 m disc; a centre 26 m outside the cell, never on a pin; a radius of 500 m or 1,000 m; a size that no clock, setting or member row changes, only a migration that makes cells coarser, at most once a month. The driver and the riders of the same car see the exact pickups (V-4) |

### 1.3 Server components owned or used by this section
| Component | Kind | Caller | Does |
|---|---|---|---|
| OSRM `osrm-routed` | Docker service (the self-hosted stack's compose `routing` profile, on the free staging host or USJ's VM) | Edge Functions only | `route`, `table`, `nearest` |
| `trip-quote` | Edge Function (section 03 §4.3; modes `publish`, `insert`, `invite`, `edit`, `recompute`, `refine`; 02 `route_quotes.mode`) | the app; pg_net for `recompute` | builds route quotes (§3.3) and stores them through `svc.store_route_quote` (not for `refine`); returns the transient traffic hint |
| `search-trips` | Edge Function (section 03 §4.4) | passenger search | calls `search_trips`, then one batch `trip-quote` `refine` (§2.3), ranks (§2.4) |
| `eta-live` | Edge Function (new; user JWT, driver of an active live session) | the driver's task every 60 s | §5.6 |
| `fuel-price-fetch` | Edge Function (service role) | pg_cron hourly, active 07:00–22:00 Beirut | §7.7 |
| `_shared/traffic-provider.ts` | Deno module | `trip-quote`, `eta-live` | §3.6 |

Edge Functions are called by the app with `supabase.functions.invoke()` (POST, JSON body) and by pg_cron through `pg_net` [I, the standard Supabase scheduling pattern; section 02 installs `pg_net`]. Every function verifies the JWT, reads what it needs through RLS or `svc.*` RPCs, and never trusts a client-supplied distance, duration or price.

### 1.4 Error codes added by this section
Same model as section 03 §1.3 (`PTxxx`, stable `message`, i18n `hint`).

| Code | HTTP | Raised by | Meaning |
|---|---|---|---|
| `pin_out_of_area` | 400 | `search_trips`, `create_passenger_request`, `trip-quote`, `publish_trip` (*Amended Sat 28 Nov 2026 (B28 part 2a, review round 1; decisions log)*) | Outside Lebanon's bounding box or not 1–100 km from the campus (`trip.pin_distance_km`) |
| `pin_off_road` | 400 | `trip-quote` | OSRM `nearest` snaps the pin more than `route.max_snap_m` (500 m) away, or no road leads from it to the campus (`edit` with a moved pin too) |
| `route_unavailable` | 503 | `trip-quote` (`publish`, `edit` only, after the fallback of §3.7 also failed); `eta-live` when OSRM gives no route (§5.6) | "Routing is temporarily unavailable" with a retry |
| `route_too_short` | 400 | `trip-quote` (`publish`, `edit` with a moved pin) | Base route below `route.min_distance_m` (1,000 m) |
| `live_not_open_yet` | 409 | `start_live_session` | Before `departure_at − 15 min`; `detail.opens_at` |
| `live_consent_required` | 409 | `start_live_session`, `publish_trip` (every trip, either direction; S0-58) | No current `live_location` consent (`live_location@v2` or later; one standing consent, S0-58). *Amended Sat 28 Nov 2026 (B28 part 2a, review round 1; decisions log): the current version exactly (`private.consent_version('live_location')`, through `private.has_consent`), the student's answer of the same day* |
| `live_precise_required` | 409 | app-side check before `start_live_session` | Only approximate location was granted |
| `fuel_price_invalid` | 400 | `admin_enter_fuel_price`, the fetch job | A hard check failed (§7.7.1) |
| `traffic_budget_exhausted` | — | `traffic-provider` (logged, never shown) | Monthly or daily cap reached; the free model is used silently |

---

## 2. Matching

### 2.1 What is matched
- **A trip occurrence** (`trips`): `direction`, `campus_id` (one of the active campuses, picked in the "Where to?" card; S0-30, S0-31: every trip is the member's area ↔ one USJ campus, never campus ↔ campus), the driver's pin, `departure_at`, `latest_arrival_at` (to-campus, always set), `seats_total` (1–4) and `seats_booked`, its ordered `trip_stops`, and its current `route_line` with `route_version`.
- **A passenger pin**: a point, `direction`, `campus_id` and a needed time (`p_local_date` + `p_local_time` in section 03's search inputs, `needed_at` on a `passenger_requests` row): **arrive by** for to-campus ("at the campus by", e.g. "at CST by 08:00"), **leave at** for from-campus ("leaving the campus at").
- **The time compared** (APP-CONCEPT "time fit within ±30 min"):

| Direction | Trip time | Passenger time | `Δt` |
|---|---|---|---|
| `to_campus` | `latest_arrival_at` (the promise at the campus) | arrive-by | `latest_arrival_at − needed_at` (positive = the promise is later than needed) |
| `from_campus` | `departure_at` (from the campus) | leave-at | `departure_at − needed_at` |

- **The passenger's stop:** to-campus, the pin becomes a pickup between the driver's start and the campus; from-campus, a drop-off between the campus and the driver's end. Either way it is one `trip_stops` row, of kind `pickup` (to the campus) or `dropoff` (from the campus) (APP-CONCEPT: "each accepted passenger adds their pin as a stop").

### 2.2 Eligibility (hard filters, all in SQL)
Section 03 §4.4 specifies `search_trips`; this is the complete filter list it must implement, with the reason for each number.

| # | Rule | SQL |
|---|---|---|
| E1 | Published, requestable | `t.status = 'scheduled' and t.departure_at > now() + setting 'request.expiry_before_departure'` (15 min, DL-11; student answer, 28 Sep 2026: was 60 min) |
| E2 | Same campus and direction, the campus open | `t.campus_id = p_campus_id and t.direction = p_direction`, and `campuses.active` for `p_campus_id` (else ~~`invalid_input`~~ `not_found`, `field: campus_id`; *amended Sat 28 Nov 2026, B30 part 1a: 03 §4.4 and §1.3 own the code, as publish_trip, 03 DL-18*): closing a campus is configuration (S0-30), so a closed campus returns nothing. A trip to another campus is never a candidate, even when its route passes the pin (CSM, CSH and CIS lie within about 300 m on Rue de Damas) |
| E3 | Time fit | `abs(extract(epoch from Δt)) <= 60 * setting 'match.time_window_min'` (30) |
| E4 | Inside the horizon | `needed_at` within `[now, now + setting 'trip.publish_horizon']` (7 days), else `horizon_exceeded` |
| E5 | A free seat | `t.seats_booked < t.seats_total` |
| E6 | A route exists | `t.route_line is not null` (an `estimated` straight line counts, §3.7) |
| E7 | Corridor | `extensions.st_dwithin(t.route_line, p_pin, setting 'match.corridor_radius_m')` (3,000 m, geography, metres, GiST) |
| E8 | Not me, not blocked, driver active | `t.driver_id <> auth.uid()`, the driver not in `private.block_set(auth.uid())`, the driver's account active |
| E9 | No duplicate | no `pending` or `accepted` `ride_requests` row links this passenger and this trip |
| E10 | No overlapping booking | the passenger has no active booking whose trip overlaps `[departure_at, planned_arrival_at]` (section 03 `booking_conflict`) |
| E11 | Pin valid | inside the Lebanon bounding box (35.10,33.05 → 36.63,34.70 [V, research 04 §0.2]) and 1–100 km from the chosen campus's `location` (`trip.pin_distance_km`), else `pin_out_of_area`. The box holds every campus of the list (the northernmost, CLN at Ras Maska, 34.40 N; the southernmost, CLS at Saida, 33.57 N [V, `ui-design/docs/design/campuses.md`]) |

- **Why 3,000 m:** campuses such as CST sit on a hill with few access roads; OSRM measured road factors of 2.57–2.64 for short hops to CST (Dora, Baabda) [V, research 04 §3.3], so a tight straight-line corridor would miss trips that are cheap in real driving. The exact detour (§2.3) decides; each extra candidate costs only one OSRM matrix row.
- **Order and size:** section 03's cheap estimate `est_detour_s = 2 × ST_Distance(route_line, pin) × 1.4 ÷ 8.33 m/s`, then `|Δt|`; at most `p_limit` rows, **default and maximum 20** (the section 08 V-1 cap holds even for a direct call; `search-trips` refines the first 10 of them). Critic pass: the earlier "30, ≤ 50" contradicted 02 §7.1, 03 §4.4 and 08 V-1.
- **Extra outputs this section needs:** `route_fraction = ST_LineLocatePoint(route_line::geometry, pin::geometry)` (the insertion hint and the degraded-mode ordering) and, per stop, `leg_duration_s`, `leg_distance_m`, `planned_eta_at` and `promised_at`, with `owner_id` and `booking_id` stripped (section 02 DM-6). *Amended Sat 28 Nov 2026 (B30 part 1a, review round 1; decisions log): the per-stop legs and times never reach the search row (the stops are the two ends and areas, S0-95); `refine` reads them, with the real points, through `svc.get_trip_for_quote` with the service key (03 §4.4) *(superseded Wed 23 Dec 2026: `svc.refine_context` gives public points only, see §2.5)*, and the row carries only `route_fraction`.* *As built Wed 23 Dec 2026 (B30 part 1a; decisions log): that read is `svc.refine_context(p_caller, p_campus_id, p_direction, p_pin_lat, p_pin_lng, p_trip_ids)`, service-only, which answers only the trips among the (at most ten) ids that the caller's own `search_trips` could show (E1, E2, E5 to E9, the corridor on the cut line too) and leaves any other id out in silence, gives a rider's stop as the centre of its V-9 area (so no number of the refinement depends on more than a searcher can see) and sends no stored leg, route total, planned time or promise (a promise is the quoted ETA at the exact stop: a distance measure); the member call before it is `begin_trip_quote` in `pin` mode.*

### 2.3 Refinement: the best-insertion detour (`trip-quote`, mode `refine`, batch)
*Amended Wed 23 Dec 2026 (B30 part 1b; decisions log): the legs between two stops are not the stored ones, the two directional `/table` calls are one full matrix, a stored promise is not used (it is the ETA at the exact stop) and the points are public ones; see the amendment in §2.5.*
`search-trips` makes **one** `refine` call for its first `match.refine_top_n` (10) candidates (section 03: 4 s budget; on timeout the estimates stay). For each candidate:
1. Take its ordered stops `S0 … Sk`. `S0` and `Sk` are fixed (to-campus: the driver's start and the campus; from-campus: the campus and the driver's end). Existing passenger stops keep their order (D4-4).
2. For every position `i ∈ 1…k` (between `S(i−1)` and `S(i)`), build the ETA chain of §3.4 with the pin inserted (factor, dwell, and the section 03 §3.7 rule that an existing pickup never happens before its `promised_at`).
3. **Winner** (section 03 §3.7): the smallest campus ETA (to-campus) or the smallest total duration (from-campus); ties → the smallest largest shift of an existing stop; then the earliest position.
4. `detour_s = new total free-flow duration − current total`, `detour_m` likewise.
5. Drop the candidate if `detour_s > setting 'match.max_detour_s'` (1,200 s) or if OSRM returns `null` (unreachable).

**OSRM calls (two per search, whatever the number of candidates):**
- Coordinates = `[P] ∪ {all distinct stops of the candidates}` (at most 1 + 10 × 6 = 61 points).
- `/table/v1/driving/{coords}?sources=0&annotations=duration,distance` gives `P → every stop`; the same with `destinations=0` gives `every stop → P`.
- The legs between consecutive existing stops come from the stored `trip_stops.leg_duration_s` and `leg_distance_m` (the same OSRM dataset, computed at the last applied quote). If `trips.osrm_dataset_version` is older than the running dataset, they are still used (the difference is seconds) and the trip is marked for a recompute (§3.3.4).

**Also computed per surviving candidate:** the passenger's stop ETA; `campus_eta_at` with the stop inserted (to-campus); `breaks_promise = campus_eta_at > latest_arrival_at` (shown to both sides, never a filter: "the driver is warned and decides"); `detour_min_display = ceil(detour_s × tod_factor(stop time) / 60)` ("+6 min at this hour", on the driver's screens; no "≈" in the app, S0-58). Ranking uses the free-flow `detour_s`, which is stable across hours. `refine` stores nothing.

### 2.4 Ranking
Sort the survivors by, in order:
1. `detour_bucket = ceil(detour_s / setting 'match.detour_bucket_s')` (120 s): two trips 40 s apart are "the same detour" [I: OSRM's own error is of that order];
2. `abs(Δt)`;
3. `departure_at` ascending;
4. `trip_id` ascending (determinism for tests).

Ranking is always **within one campus and one direction**: the search carries the campus the member picked in the "Where to?" card (§4.5), E2 keeps only trips to (or from) that campus, and results for different campuses are never mixed, merged or compared. The order of the campuses in the "Where to?" list (recent ones first) is the app's list order (05 M22), not a ranking of trips. A member who wants a different campus searches again.

Return at most `match.max_results` (20, section 03). A to-campus card whose promise is later than the passenger's arrive-by carries the badge `arrives_after_your_time` with the minutes.

### 2.5 API shapes
`search-trips` request (POST):
```json
{ "direction": "to_campus", "campus_id": "…", "pin": { "lat": 33.9790, "lng": 35.6195 },
  "local_date": "2026-10-06", "local_time": "08:00" }
```
Response:
```json
{ "mode": "refined",
  "results": [ {
    "trip_id": "…", "route_version": 3,
    "driver": { "first_name": "…", "last_name": "…", "verified": true },
    "departure_at": "…", "latest_arrival_at": "…", "time_delta_s": -600,
    "detour_s": 214, "detour_m": 1830, "detour_min_display": 6,
    "insert_after_seq": 1, "stop_eta_at": "…", "campus_eta_at": "…", "breaks_promise": false,
    "seats_left": 2,
    "price": { "seen_minor": 165, "currency": "USD", "lbp_display": 147000, "drops_if_others_join": true },
    "reliability": { "late_cancellations": 0, "no_shows": 0, "late_arrivals": 1 },
    "route": "<encoded polyline, precision 5>",
    "stops": [ { "seq": 0, "kind": "origin", "label": "Jounieh – Kaslik", "point": { "lat": 33.9790, "lng": 35.6195 } },
                { "kind": "pickup", "centre": { "lat": 33.9561, "lng": 35.6044 }, "radius_m": 250, "count": 1 } ] } ] }
```
- *Amended Sat 28 Nov 2026 (B30 part 1a; decisions log): one name set.* The `search_trips` row (03 §4.4, as built) carries `route` (the encoded polyline, precision 5, as `get_trip`; never GeoJSON), `driver {first_name, last_name, verified}` (the app joins the two names; no driver id), `est_detour_s`, `time_delta_s`, `route_fraction` and `est_pickup_eta_at`; the stops are the two ends exact and each pickup or drop-off as an area (08 V-9, S0-95; part 1b). `search-trips` adds `detour_s`, `detour_m`, `stop_eta_at` and the other refine fields above; 05 M26's `prospect_preview.extra_detour_s` is this `detour_s`, and its `pickup_eta_at` this `stop_eta_at`. A row `refine` did not reach keeps `est_pickup_eta_at` (`departure_at + route_fraction × route_duration_s`, to the campus) as its pickup estimate, and `search-trips` returns the time window it searched (`match.time_window_min`). *As built Thu 24 Dec 2026 (B30):* the window is not in the search's answer; the app reads it with `get_search_time_window()` (any active member; minutes each side of the asked time), so it is right also when the app reads `search_trips` itself, and the search is unchanged.
- `price` appears only with `features.pricing` (X3); `reliability` with X4; the car with X1.
- **The passenger's card** (07 §5.5 TripCard; amended Thu 8 Oct 2026, S0-58): a to-campus card leads with the pickup range of §5.6.1, computed from `stop_eta_at` (no `promised_at` exists before acceptance), and "by HH:MM" from `latest_arrival_at` (amended Sat 10 Oct 2026, S0-64: the card shows that time under a small "Arrives by" label instead of "by HH:MM", 07 §5.5; the field is unchanged); it shows **no detour** and no car. The list stays ranked by the detour (§2.4), the driver's screens keep it (§2.6, §2.7), and the trip page M26 keeps the car, so `detour_s`, `detour_min_display` and the car stay in the response.
- `mode = "estimates_only"` when OSRM or `refine` failed (§2.9).
- *Amended Wed 23 Dec 2026 (B30 part 1b; decisions log):* what a member reads of a refined trip is narrowed, and what `refine` computes from is too. The exact `detour_s`, `detour_m`, `insert_after_seq`, `stop_eta_at` and `campus_eta_at` are a distance oracle on a stop that 08 V-9 shows a searcher only as an area (a pin moved along the road, with those numbers, locates it to a few metres; and even the detour in whole buckets locates it with about seven pins; found by the round-1 and round-2 critics), as the invite answer already narrowed them (decisions log, B32 part 4B). So `refine` measures on public points only: a rider's pickup or drop-off arrives as the centre of its V-9 area (`svc.refine_context`, part 1a), the trip's two ends exact (S0-100), no stored leg or route total; one OSRM `/table` over the pin and the distinct stop points (at most 61) gives every leg, the line as it stands and the line with the pin alike (this replaces the two directional `/table` calls above). `trip-quote`'s `refine` mode answers, per trip, `trip_id`, `route_version`, `detour_s` rounded up to a whole `match.detour_bucket_s`, `detour_min_display` from that bucket, and `breaks_promise`; no position, distance or stop or campus time. The exact numbers stay inside the function. The pickup range of a result card keeps coming from `search_trips`'s own `est_pickup_eta_at` until the student decides otherwise. No stored promise is used either (round 3: `promised_at` is the quoted ETA at the exact stop, and `breaks_promise` made it a bisectable oracle: recovered to 1 s in 13 calls), so the chain runs on public points and times only. Residuals, flagged for the student: the ranking and `breaks_promise` are less exact than with the true stops and promises (a driver who waits for a promised pickup is not modelled; the accept quote still holds the true flag); bucket edges can be searched with many pins (at most 30 refine calls a minute, 60 searches per 10 minutes).
- Driver fields follow the ride-context rule (section 02 DM-5); a search result is a ride context. **No role and no faculty** (S0-19, S0-20, Fri 2 Oct 2026); faculty appears only on the person card and the member's own profile, never on a card (S0-36). ~~Every member is shown as "USJ verified", so the response needs no field for it.~~ Retired Fri 2 Oct 2026 (S0-35): the driver object carries the earned mark as the boolean `verified` (02 §5.5, 03 DL-19), true once the driver's stored milestone `profiles.verified_at` is set (S0-38: set once at the first completed ride or drive, never cleared); nothing else about the mark (no date, reason or event) is returned, and it plays no part in the ranking.
- The request carries one `campus_id`; the response is for that campus only (§2.4).

### 2.6 Driver side: passenger pins along my route
- **Prefilter:** `search_passenger_requests(p_trip_id)` (section 03 §4.4): open pins with the same campus, direction and local date; `|Δt| ≤ 30 min` against the trip's promise (to-campus) or departure (from-campus); inside the 3,000 m corridor; not blocked either way; passenger active; no pending or accepted link with this trip; ordered by `est_detour_s`, then time fit; at most 20 (02 §7.1, 08 V-3).
- **Refinement:** the trip page makes one `trip-quote` `refine` call in its second batch form (**one trip, up to 10 pins**): OSRM coordinates = the trip's stops ∪ the pins, `/table` with `sources = stops, destinations = pins` and the reverse; then the same winner rule and `detour_s` as §2.3 for each pin.
- **Ranking:** detour bucket, then `|Δt|`, then the pin's `created_at` (older first), then id.
- *As built Wed 23 Dec 2026 (B32 part 5a, the database side of the pin refine; decisions log; student decision 17 Dec 2026):* the pin is measured from the **centre of its V-9 area**, never from its true point. `public.begin_pin_refine(p_trip_id, p_passenger_request_ids)` (the driver's own token: active member, own scheduled trip, one to ten distinct ids, the shared `trip_quote` limit) then `svc.refine_pins_context(p_caller, p_trip_id, p_ids)` (service key): the trip with its live stops (the driver's own, exact) and, for each asked id that `search_passenger_requests` would list for that trip (its filters, re-applied), `{passenger_request_id, point}` with `point` the area centre (`private.point_area`, which depends on the cell only). A driver with several trips on different lines therefore cannot compare numbers to narrow a pin below its area: every true point of one cell gives the same answer, whatever it asks, once the pin is listed (pgTAP `83-refine-pins-context`); whether it is listed still follows the corridor test at the true point, exactly as in the search itself. The ranking is slightly less exact than with true points; that is the cost of the rule.
- **Each row shows:** the passenger's full name with the earned Verified check when `verified` is true (ride context; 02 §7.1, S0-35, S0-38; no role or faculty, S0-19, S0-20, S0-36), the pin label, the needed time, the note (≤ 200 characters), the detour, the new campus ETA, `breaks_promise`, and an **Invite** button (which asks `trip-quote` for an `invite` quote before `create_invite`, section 03).
- *As built Wed 23 Dec 2026 (B32 part 5b, the Edge Function side of the second `refine` form; decisions log):* `POST {mode: "refine", trip_id, passenger_request_ids}` (exactly those three keys, one to ten distinct ids; a body with `trip_id` is this form, one without is the search's) with the driver's token. The function calls `public.begin_pin_refine` with the token (it names the caller and the checked trip), then `svc.refine_pins_context` with the service key and ids only, then ONE OSRM `/table` over the pins (each as the centre of its V-9 area) and the trip's stops. It holds no coordinate of a pin: the body and both calls carry ids. The answer is `{mode, results}`, one row per pin in the order asked: `{passenger_request_id, detour_s (a whole `match.detour_bucket_s`), detour_min_display, campus_eta_at (to a campus only, rounded up to a whole minute), breaks_promise}`; a pin over `match.max_detour_s` or with no route is left out; OSRM down or past the 4 s budget is `estimates_only` with no result. No stored promise is read, as in the search's form. The app's M28 already calls it (05, as built 24 Dec 2026).

### 2.7 Requests and invites: the rules this section adds
Section 03 owns the `ride_requests` and `passenger_requests` state machines; these are the matching-side rules.

| Rule | Value | Enforced in |
|---|---|---|
| Price seen | `price_seen_minor = seat_price(trip, seats_booked + 1)` computed server-side at creation; never taken from the client | `create_ride_request`, `create_invite` (03) |
| The driver's preview | opening a request builds an `insert` quote (detour, new ETAs, promise check, the transient traffic hint); the push to the driver carries only generic text | `trip-quote` |
| Several pending requests | up to `request.max_pending_per_passenger` (5) | 03 |
| Auto-withdraw | when one is accepted, every other `pending` request **and** invite of the same passenger with the same `direction` and the same local service date becomes `withdrawn` with `closed_reason = 'sibling_accepted'` (02); the open pin for that date is matched | `accept_ride_request` (03; it accepts both kinds) |
| Expiry | `expires_at = least(created_at + 12 h, departure_at − 15 min)`; no request or invite within 15 min of departure (DL-11) | 03 |
| Invite targets | only a pin that `search_passenger_requests` returns for that trip at invite time (re-checked inside `create_invite`) | 03 |
| Invite limits | one pending invite per (trip, passenger); `invite.max_pending_per_trip` (8) | 03 |
| Invite staleness | DL-13: re-quoted at acceptance; stale if the detour grew by more than 5 min or the promise became newly broken | 03 |
| Pins | at most `pin.max_open_per_passenger` (5) open pins; a pin expires at its needed time; the placing screen shows "Choose a nearby corner rather than your front door" (APP-CONCEPT) and up to three nearby named places valid for the chosen campus (§3.3.6, 08 V-8) | 03, app, `trip-quote` `pin` |

### 2.8 Performance targets and indexes
| Target | Value | Evidence required |
|---|---|---|
| `search_trips` p95 | ≤ 50 ms with 2,000 scheduled occurrences in the 7-day horizon, spread over the active campuses (the demo generator's split; the leading `campus_id` of the indexes below keeps one campus's search independent of the others) | `EXPLAIN (ANALYZE, BUFFERS)` in `docs/perf/matching.md`, on the demo generator seeded at 10× |
| OSRM `/table`, 61 coordinates, one source row | p95 ≤ 100 ms on the staging host | k6 `perf/osrm-table.js` |
| `search-trips` end to end, warm | p95 ≤ 800 ms (cold starts reported separately) | k6 `perf/search.js` |
| Throughput | 20 searches/s sustained without error (a 3,000-DAU morning is about 5/s [I]) | the same k6 run |
| Driver-side pins with refinement | p95 ≤ 800 ms warm | k6 |

Indexes (section 02 creates them; listed so the plan can be checked): `trips using gist (route_line) where status = 'scheduled'`; `trips (campus_id, direction, status, departure_at)`; `trips (campus_id, direction, status, latest_arrival_at) where direction = 'to_campus'`; `passenger_requests using gist (pin) where status = 'open'`; `passenger_requests (campus_id, direction, needed_at) where status = 'open'`; `bookings (trip_id, status)`; `ride_requests (trip_id, passenger_id, status)`.

### 2.9 Error and degraded cases
| Case | Behaviour |
|---|---|
| OSRM down or `refine` over its 4 s budget | `search-trips` returns the `search_trips` list ranked by `est_detour_s` then `\|Δt\|`, `mode = "estimates_only"`; the result list says "Detour estimated" (the passenger's cards show no detour since S0-58) |
| A candidate unreachable in OSRM (`null` cell) | dropped silently |
| The pin snaps more than 500 m from a road | `pin_off_road`; the app asks the user to move the pin |
| No result | the app offers "Post a request pin" (`create_passenger_request`) |
| The trip fills between search and request | `create_ride_request` raises `trip_full` |
| The route changed between search and request | the request is created; the driver's preview is recomputed (§2.7) |
| Blocked pair | never shown (E8); an RPC on a hidden trip returns `not_found` (section 03 §1.3) |

### 2.10 Acceptance checks (matching)
- **pgTAP on `search_trips`** (fixture: 12 synthetic trips around the Jounieh highway and the Metn with hand-built route lines): each of E1–E11 has a positive and a negative case (a trip departing in 14 min is absent, one in 16 min present; the ±30 min boundaries at 1,800 s and 1,801 s; a full trip absent; a blocked driver absent in both block directions; a suspended driver absent; the caller's own trip absent; a duplicate request absent).
- **Deno unit tests for `refine`** with a fake OSRM (a fixed matrix): the §2.3 winner rule and its ties, the hard cap, `null` cells, bucket ranking (detours of 130 s and 230 s share bucket 2 and are ordered by `|Δt|`; a 110 s detour, bucket 1, ranks above both whatever its `|Δt|`), deterministic order, both batch forms.
- **Campus cases (pgTAP, added for the campus update of 2 Oct 2026):** the fixture adds trips to CSM and CLS. A CST search never returns the CSM trip, even with a pin on its route; a search for a campus with `active = false` raises ~~`invalid_input`~~ `not_found` (*amended Sat 28 Nov 2026, B30 part 1a: 03 §4.4*); a pin 0.5 km from CSM is `pin_out_of_area` for CSM but valid for CST; a pin in Saida is valid for CLS; the 1–100 km check is always measured from the chosen campus's own point, never from CST.
- **Integration against the real OSRM** (the CI service container of §3.9): a pin at the Kaslik highway exit ranks a Jounieh → CST trip above a Baabda → CST trip; a pin in Saida finds a Saida → CLS trip; detours within ± 20 % of a manual `route` call through the same points.
- **Maestro** `search-and-request.yaml`: persona Maya drops a pin, sees ranked cards with detour and time fit, requests the first one.
- **Privacy:** no search output contains `owner_id`, `booking_id` or a passenger name (pgTAP on the JSON keys); the driver's Verified mark appears only as the boolean `verified`, with no date, reason or event key (03 T-VER-10; identity rules, 2 Oct 2026).

---

## 3. Routing, stops and ETAs

### 3.1 OSRM deployment
- **Engine:** `ghcr.io/project-osrm/osrm-backend`, pinned by digest. OSRM now uses calendar versions; the current release is **v26.9.0 (1 Sep 2026)** [V, GitHub releases API]. BSD-2 licence [V, research 04 §3.1].
- **Data:** the Geofabrik Lebanon extract (about 50 MB) [V, research 04 §3.2], the whole country, so every USJ campus of the list (Beirut, Mar Roukoz, Ras Maska, Saida, Zahlé, Taanaïl) is already routable: the campus update of 2 Oct 2026 needs no new extract and no second OSRM instance; car profile; `osrm-extract -p /opt/car.lua` → `osrm-partition` → `osrm-customize` → `osrm-routed --algorithm mld --max-table-size 100`. Budget 1.5 GB RAM, route p95 < 500 ms (PLAN G4). *As built Thu 24 Dec 2026 (B15; decisions log):* the cap is 512 MiB, not 1.5 GB: the first build's graph is 286 MiB on disk and the server used 201 MiB after the build checks; the check now adds a load of routes and 61-point tables under that cap and prints both p95.
- **Logging:** `osrm-routed` runs with request logging at warning level (`--verbosity WARNING` [I: confirm the flag with `osrm-routed --help` in step R-1]); its container log keeps 1 day; the Caddy site block in front of it has `log` disabled. Every OSRM URL carries coordinates in its path [V, research 09 §3.5], so invariant PV-2 depends on this; test T-PV2 greps the logs.
- *Amended Fri 25 Dec 2026 (B15):* `--verbosity ERROR`, not `WARNING`: at warning level `osrm-routed` v26.9.0 writes the whole request target, coordinates included, when a request throws (`src/server/request_handler.cpp`, `[server error]` and `[disabled dataset error]`, read that day). The graph build searches the real server's log after its load (`tools/osrm/check.ts`): that catches request logging left on, not the warning path, which no request of the build can reach; the level itself is held by the tests of the command line.
- **Network:** every deployed environment (staging and production) is the self-hosted compose stack (section 01 AR-1), so OSRM sits on the compose network only, with no published port and no public route; Edge Functions reach it by its service name. (The earlier `X-Routing-Key` header design for a Supabase Cloud staging is dropped.)
- **Timeouts:** 2 s per call, one retry, then the degraded paths of §2.9 and §3.7.
- **Monthly refresh** (`infra/osrm/refresh.sh`, cron on the staging host, first Sunday 03:00 Beirut, built on the host (Oracle's 12 GB A1, option a since the hosting order of 28 Sep 2026); only if Azure, on option (b), whose 4 GB host is off at night, the build runs off the host and only the copy, the checks and the swap run on it, in the day, 01 §5.4.1, §9.1; verifier fix, 28 Sep 2026): download the new extract → build into `/data/osrm/<pbf-date>/` → smoke-test the golden routes (Kaslik exit → CST 20.3 km ± 10 % [V, research 11 §3.4 round 2]; Jounieh → CST 20.5 km; Dora → CST 9.4 km [V, research 04 §3.3]; plus, since the campus update, one `nearest` and one `/route` from a fixed nearby place to each active campus's `location`, which must snap within `route.max_snap_m` and return a route within ± 10 % of the distance recorded at the first build, R-1) → switch the symlink → restart → `app_settings['route.osrm_dataset_version'] = '<pbf-date>'`. Future trips are refreshed lazily (§3.3.4).

### 3.2 Route data on a trip (columns section 02 must hold)
Section 03 Appendix A proposes most of these; the new ones are marked.

| Table | Column | Type | Meaning |
|---|---|---|---|
| `trips` | `route_line` | geography(LineString,4326) | the current route through all stops, simplified (Douglas–Peucker, `route.simplify_tolerance_m` = 10 m) |
| | `route_version` | int | +1 at every applied quote (03) |
| | `route_status` (new) | enum `route_status`: `ready`, `estimated`, `stale` | §3.3.4, §3.7 |
| | `base_distance_m`, `base_duration_s` (new) | int | OSRM driver pin ↔ campus **without** passenger stops; set by the `publish` quote and by an `edit` quote that moves the pin; used by pricing (`D`, §7.1) and by the free-flow promise check |
| | `route_distance_m`, `route_duration_s` | int | with every stop, free-flow (03) |
| | `planned_arrival_at` | timestamptz | the model ETA of the last stop (03) |
| | `osrm_dataset_version` (new) | text | the extract date the legs came from |
| | `peak_applied` (new, X3) | boolean | §7.1 |
| `trip_stops` | `seq`, `kind`, `booking_id`, `point`, `label`, `status` | (02 / 03) | |
| | `leg_distance_m`, `leg_duration_s` | int | from the previous stop, free-flow; null for `seq = 0` |
| | `planned_eta_at` | timestamptz | the current model ETA at this stop |
| | `promised_at` | timestamptz | passenger pickups: the time shown at acceptance; never moved earlier automatically (DL-2) |
| `bookings` | `direct_distance_m` (new, X3) | int | OSRM passenger pin ↔ campus, from the insertion quote (Impact USJ, §8) |

### 3.3 Route quotes: the only way route data changes
Section 03 §3.7 and §4.3 own the quote lifecycle (`trip-quote`, `svc.store_route_quote`, `route.quote_ttl` 10 min, `route_changed`, `quote_expired`, `late_risk_not_acknowledged`, `svc.apply_route_recompute`). This section defines how the numbers inside a quote are computed.

#### 3.3.1 Modes (section 03's list) and what each sends to OSRM
| Mode | Built when | Stops sent to OSRM |
|---|---|---|
| `publish` | the driver fills the publish form | `[driver pin, campus]` or `[campus, driver pin]` |
| `edit` | the driver changes the departure, the promise or the pin | the current stops with the patch applied |
| `insert` | the driver opens a request (preview and acceptance) | the current stops with the pin at its best position (§2.3 winner rule) |
| `invite` | the driver creates an invite; the passenger accepts it (DL-13 re-quote) | the same as `insert` |
| `recompute` | a passenger stop was removed (the `route.recompute` event), a retry after an estimated route, or a trip whose `osrm_dataset_version` is old | the current stops |
| `refine` | search and the driver's pin list (§2.3, §2.6) | `/table` only; nothing is stored |
| `pin` | the pin picker checks one point (section 05 M17) for the campus already picked | OSRM `nearest`, then one `/route` point ↔ that campus without geometry for the drive time; the nearby places of §3.3.6; nothing is stored |

#### 3.3.2 Computation inside `trip-quote`
1. Load the snapshot through `svc.get_trip_for_quote(trip_id)` (03).
2. Snap check for a new point: OSRM `nearest`; more than `route.max_snap_m` (500 m) → `pin_off_road`.
3. `insert` / `invite`: pick the position with `/table` (§2.3), then one `/route` for the winning sequence.
4. `GET /route/v1/driving/{S0;…;Sk}?overview=full&geometries=geojson&steps=false&annotations=false` → `legs[i].distance`, `legs[i].duration` and the geometry (N points give N − 1 legs [V, research 12 §1.5]). 3 s timeout (03), one retry.
5. The ETA chain of §3.4; the promise checks of §3.5; for `insert` and `invite`, `detour_s`, `detour_m`, `campus_eta_at`, `breaks_promise`, `late_by_s` and every existing stop's `shift_s` (03 uses shifts above `route.shift_notify_threshold_s`, 300 s, for DL-3).
6. `publish` / `edit` of the pin: `base_distance_m` and `base_duration_s`. `insert` / `invite`: `direct_distance_m` (one extra `/route` pin ↔ campus without geometry).
7. X3: `price_preview_minor = seat_price(trip, seats_booked + 1)` (§7.4).
8. X2: the transient **traffic hint** (§3.6), only for the driver's own `publish`, `edit`, `insert` and `invite` views. It is returned beside the quote and **never written into it**: `route_quotes.provider` is `osrm` or `fallback`, never a traffic value, and no stored ETA comes from the provider (PV-3; see §11 note N6).
9. `svc.store_route_quote(jsonb)` (not for `refine`) with section 03's fields plus `base_distance_m`, `base_duration_s`, `direct_distance_m` and `osrm_dataset_version`.

#### 3.3.3 Applying a quote
Section 03 §3.7: the committing RPC checks the `route_version` and the expiry, renumbers the stops as in the quote, writes the legs, `planned_eta_at`, `route_line`, `route_distance_m`, `route_duration_s` and `planned_arrival_at`, sets the new stop's `promised_at`, and increments `route_version`. This section adds: it also writes `base_distance_m` / `base_duration_s` (`publish`, `edit` of the pin), `bookings.direct_distance_m` (`insert` / `invite`), `osrm_dataset_version`, `route_status = 'ready'` (or `'estimated'` for a fallback quote) and, X3, recomputes `peak_applied` when the departure time or the pin changed (§7.1).

#### 3.3.4 Recompute without a person
- A removed stop emits `route.recompute` (03); `trip-quote` in `recompute` mode then calls `svc.apply_route_recompute(trip_id, quote_id)`, which applies only on an unchanged `route_version` and never moves a `promised_at` earlier (DL-2). Until then `route_status = 'stale'` and the old line stays (good enough for corridor matching). *As built Thu 24 Dec 2026 (B30; decisions log):* search does not use the old line while a route is `stale`, since it runs through the removed rider's stop: it uses the straight line between the two ends (03).
- `private.job_route_retry(p_now)` (new; pg_cron every 10 min, job `route-retry` in section 03 §6) re-emits `route.recompute` for future trips whose `route_status` is `stale` or `estimated`, or whose `osrm_dataset_version` differs from `app_settings['route.osrm_dataset_version']`, at most 20 per run, `FOR UPDATE SKIP LOCKED`. *As built (B36 part 5b, Fri 25 Dec 2026): the candidate read `svc.recompute_candidates` takes no row lock; the apply locks the trip and drops a second quote as stale (`route_version`), and a trip whose route as it stands has a real recompute quote under 30 minutes old is left out, so the same inputs are not tried again at once.* *As built (B36 part 5c, Fri 25 Dec 2026): the job wakes the Edge Function `trip-quote` (signed wake, `recompute` sweep) only while `private.recompute_candidates` names a trip; the 20-per-run cap belongs to the sweep.*

#### 3.3.5 `route_cache` (section 02)
- Used only for `publish` quotes whose driver point **is a curated `places` row** and that have no passenger stops. Logical key: `(place_id, campus_id, direction, osrm_dataset_version)`; value: distance, duration, line.
- **Per campus** (campus update, 2 Oct 2026): every entry belongs to one campus and one direction. 02's key (a hash of the ordered stop coordinates, the time bucket and the dataset version) already separates campuses, because the campus point is one of the coordinates; nothing is shared between two campuses, even the three on Rue de Damas.
- A member's own pin is never cached (the cache would outlive the trip).
- *As built Sat 26 Dec 2026 (B15; decisions log):* `trip-quote` (`publish`) reads `svc.read_route` for any pin before it asks OSRM, and writes nothing: only rows written elsewhere (the demo seed's place pairs) can hit, so no member's pin is ever cached. The key is `sha256` of the profile, the two points at 5 decimals and the dataset version, with no time of day since OSRM's routes are free-flow (`_shared/route-key.ts`). The read is given 1 s. A hit skips the snap check, so whatever writes a row must refuse a point further than `route.max_snap_m` from a road.
- The demo seed precomputes, in both directions and `pinned`, every pair of an active curated place and an active campus whose straight-line distance is within `trip.pin_distance_km` (1–100 km), i.e. at most places × active campuses × 2 rows (02's seed has about 50 places plus about 3 around each of the three regional areas, so at most about 59 × 9 × 2 ≈ 1,060, fewer after the distance rule; 02 §14 itself precomputes each place only with the campuses of its own region [I], and which rule the demo seed uses is for 02's seed owner) (PLAN F6: OSRM has no SLA on the demo path). A campus opened later gets its pairs by rerunning the same seed script for that campus (step R-2) [I].
- *As built Sat 26 Dec 2026 (B15; decisions log):* staging's `demo-reset.sh` writes these rows after each reset, when the host has a routing graph: `tools/seed/demo-routes.sql` lists every active place that is not a campus gate with every active campus inside `trip.pin_distance_km`, and `tools/seed/demo-routes.ts`, in a container that reaches the route server, asks for each pair both ways, leaves out a place further than `route.max_snap_m` from a road, and replaces the pinned rows. The demo seed itself writes none, and a local `demo:reset` none.

#### 3.3.6 Nearby places for the pin hint (the `pin` mode, 08 V-8)
The pin hint (APP-CONCEPT: "choose a nearby corner rather than your front door") offers up to three one-tap alternatives. They depend on the campus picked, because a valid pin must be 1–100 km from **that** campus (E11).
- **Which places:** active `places` rows of kind `landmark`, `highway_exit` or `meeting_point` (never `campus_gate`: a gate is a campus end, not a member's pin), within `pin.nearby_places_radius_m` (1,500 m [I]) of the pin, that are themselves 1–100 km from the chosen campus; nearest first; at most 3.
- **What each carries:** `place_id`, `name`, the straight-line distance from the pin rounded to 50 m, and the drive time to (or from) the chosen campus from `route_cache` when the pair is seeded (§3.3.5), else from the same `/route` call pattern (one extra call per place, at most 3, inside the `pin` quote's 3 s budget; on timeout the time is left out).
- **"Common spots"** in the pin picker (05 M17) lists the same kinds, filtered by the same 1–100 km rule for the chosen campus, ordered by distance from the camera centre; so a member choosing CLS whose map is on Saida sees places around Saida first.
- **Coverage:** 02's seed (about 50 places in Beirut, the Metn and Kesrouan, plus about 3 around each regional campus area, 02 §14, updated 2 Oct 2026) gives the regional campuses only a few common spots; which ones, and whether that is enough, is OQ4-10.
- Nothing is stored; the response never contains another member's pin.

### 3.4 The ETA model (stored, free, always on)
```
t_depart(S0) = departure_at
for i = 1 … k:
    t_arrive(S_i) = leg_end(t_depart(S(i−1)), leg_duration_s(i))
    if S_i is an existing pickup with promised_at:                              -- section 03 §3.7, DL-2
        t_arrive(S_i) = max(t_arrive(S_i), promised_at(S_i))                    -- the driver waits, never earlier
    t_depart(S_i) = t_arrive(S_i) + (kind(S_i) in ('pickup','dropoff') ? setting 'trip.pickup_dwell_s' (60) : 0)
planned_eta_at(S_i) = t_arrive(S_i);   planned_arrival_at = t_arrive(S_k)

leg_end(t, d):                                       -- d = free-flow seconds of one leg
    slice = setting 'eta.long_leg_slice_s' (900)
    if d <= 3 × slice:                               -- legs up to 45 min: one factor (unchanged since 27 Sep)
        return t + ceil(d × tod_factor(day class and local time of t))          -- Asia/Beirut
    while d > 0:                                     -- longer legs (campus update, 2 Oct 2026)
        part = min(d, slice)
        t    = t + ceil(part × tod_factor(day class and local time of t))
        d    = d − part
    return t
```
- The factor at a leg's **start** applies to the whole leg when the leg is at most 45 minutes free-flow (simple and deterministic; a typical Greater Beirut leg to CST, CSM, CSH, CIS or CFDSS is of that kind, e.g. Jounieh → CST in 22 min). Since every campus is a destination (S0-30), a leg can be much longer (a home in Beirut to CLN at Ras Maska or to CLS at Saida, for example); such a leg is cut into 15-minute slices of free-flow time, each factored at its own start, so a 06:30 departure that drives into the 07:00 peak is not timed at the 06:30 factor for 80 km. The golden cases ETA-1 to ETA-6 are unchanged; ETA-7 and ETA-8 test the slices and their threshold.
- To-campus trips are anchored on `departure_at` from the driver's pin; from-campus trips on `departure_at` from the campus. The dwell applies at passenger stops (pickups to-campus, drop-offs from-campus).
- Display: `HH:MM`, rounded to the nearest minute, labelled "estimated", a plain time with **no "≈"** anywhere in the app (S0-58); a screen reader says "about 07:41" for a single estimate and "between 07:39 and 07:43" for the pickup range (§5.6.1); promise checks use seconds.
- Implemented once in TypeScript inside `trip-quote` (`_shared/eta-model.ts`) and once in SQL (`private.plan_stop_times(p_legs jsonb, p_departure_at timestamptz, p_kinds text[], p_promised timestamptz[])`, used when factors change and by the tests); one shared fixture file (`fixtures/eta-golden.json`) keeps both in step.
  *As built, Wed 9 Dec 2026 (B15 part 3a; decisions log):* the fixture is `packages/test-fixtures/golden/eta.json` (09 §9.4's golden layout), written into `supabase/tests/golden/eta_golden.test.sql` by `tools/golden/gen.ts` and read by `eta-model.test.ts`; `plan_stop_times` returns the planned arrival at each stop after the origin as a `timestamptz[]` (leg i ends at stop i; kinds `pickup`, `dropoff`, `destination`; a promise on a pickup only), with `private.tod_factor` and `private.eta_leg_end` beside it. `eta.tod_factors` is stored as `{windows: [{days, start, end, factor}], otherwise}`: the table below, with `otherwise` 1.05 for every hour no window covers (Saturday outside 10:00–20:00, Sundays, holidays and, a seed added here, Mon–Fri 23:00–05:00); an all-campus `public` or `usj` holiday counts as a Sunday, a `closure` or one campus's holiday does not; factors are read to two decimals. Both models check the whole table on every read against 06 §9's shape (bounds `HH:MM`, an end of `24:00`, start before end, days 1–7, every factor 1.00–3.00 with two decimals; each number read as JSON reads it, the nearest double; the first window that holds wins), and a table in any other shape fails closed (`invalid_state`), so the two never read one table two ways (review rounds 1 and 2, and the targeted check after them). The generated pgTAP first checks that the seeded settings are the fixture's, so the golden cases run on the defaults.

**Default `eta.tod_factors`** (in `app_settings`, audited like every setting). The values are seeds [I] that the calibration replaces:

| Day class | Local window (Asia/Beirut) | Factor |
|---|---|---|
| Mon–Fri, not a `holidays` holiday | 05:00–06:30 | 1.10 |
| | 06:30–07:00 | 1.40 |
| | 07:00–08:30 | 1.80 |
| | 08:30–09:30 | 1.50 |
| | 09:30–15:00 | 1.25 |
| | 15:00–16:00 | 1.40 |
| | 16:00–18:30 | 1.70 |
| | 18:30–20:00 | 1.35 |
| | 20:00–23:00 | 1.10 |
| Saturday | 10:00–20:00 / other hours | 1.20 / 1.05 |
| Sunday, public and USJ holidays | all day | 1.05 |

Why this order of magnitude: OSRM gives free-flow times from its static car profile [V, research 09 §4]; it measured Jounieh → CST at 20.5 km in 22 min, about 56 km/h [V, research 04 §3.3]; IPTEC (2016) reports Greater Beirut peak speeds of 15–30 km/h [V, research 11 verification #16], a ratio of 1.9–3.7. The 1.80 morning factor sits on the low side of that range on purpose, so a stored ETA never looks pessimistic; the calibration corrects it with real trips. These seeds describe Greater Beirut; outside it (Tripoli, Saida, Zahlé) the same table applies until the calibration has data [I]; it probably overstates traffic there, so a regional ETA may look a little late until it is calibrated.

**Calibration (free and private):** the view `private.eta_calibration_suggestions` (new) reads completed to-campus trips that have a clean geofence arrival and a `departed` event (§6.2): `observed_s = arrived_at − departed_at − Σ dwell`, `predicted_ff_s = Σ leg_duration_s`, `ratio = observed / predicted_ff`, grouped by day class, factor window and `campus_id` (one table of factors serves every campus in v1; the per-campus grouping shows when trips to a regional campus run faster or slower than the Greater Beirut seeds, and an admin then adjusts the table or asks for per-campus factors, OQ4-9), returning median, p25, p75 and n. The console shows a suggestion when n ≥ 20 and the median differs from the current factor by ≥ 0.10; an admin applies it with a reason (audited). Nothing changes automatically, and only two timestamps per trip are used, never a position.

### 3.5 Promise checks (to-campus)
| When | Check | Outcome |
|---|---|---|
| `publish` quote | `departure_at + base_duration_s > latest_arrival_at` (impossible even free-flow) | `promise_impossible` (03): cannot publish |
| | model arrival (§3.4) > `latest_arrival_at` | warning "At this hour the estimate is 08:04, after your promise (08:00)"; publish allowed |
| | traffic hint later than the promise | an extra warning line with the traffic estimate (not stored) |
| `insert` / `invite` quote | `campus_eta_after > latest_arrival_at` | `breaks_promise = true`; acceptance needs `p_ack_late_risk = true` (03 `late_risk_not_acknowledged`); the late-arrival rule still applies (APP-CONCEPT) |
| T−15 (the driver starts the trip) | the traffic estimate, else the model, is more than 5 min after the promise | a push to the driver only: "Traffic looks heavier than usual on your route" (generic; no number stored) |
| Live | live campus ETA (`eta.campus_s`, §5.4) > promise | the driver's ETA chip turns amber; passengers see the status "Running late · at CST about 08:01" (S0-58, §5.6.1), the only place the live campus estimate shows; "by HH:MM" stays the promise |

### 3.6 The traffic-provider adapter

#### 3.6.1 The options, verified on 27 Sep 2026
| Provider | Free tier | Card | Live traffic in Lebanon | Terms that matter | Verdict |
|---|---|---|---|---|---|
| **Google Maps Platform, Routes API** | Traffic-aware requests (`TRAFFIC_AWARE`, `TRAFFIC_AWARE_OPTIMAL`) bill as **Compute Routes Pro: 5,000 free events/month, then US$10 per 1,000**; Essentials (10,000 free) has no traffic [V, pricing page; Routes usage-and-billing page] | **Yes**: "you must enable billing on each of your projects" [V] | likely [I] (not checked) | ToS §3.2.3(e): "Customer will not use the Google Maps Core Services with or near a non-Google Map in a Customer Application"; §3.2.3(b) no caching [V, ToS last modified 26 Aug 2026] | **Rejected.** Our map is MapLibre on OpenStreetMap, so a Google ETA beside it breaks §3.2.3(e); and it needs a card |
| **TomTom Routing API** | **20,000 requests/month free, "no upfront credit card needed"** (Matrix Routing 2,500) [V, docs.tomtom.com/pricing] | No | **No.** Lebanon has "Calculate Route" but no "Real-time Traffic" tick in the Routing coverage table, and is missing from the Traffic API coverage list [V, both market-coverage pages] | — | **Rejected as the traffic source**: it would add nothing over OSRM × factors. Kept as a documented alternative adapter if TomTom adds Lebanon |
| **HERE Routing v8** | Base plan with free monthly transactions (about 30,000 for routing [V-s]) | **Yes**: since 27 Mar 2025 "the Base plan requires entering a payment method during the onboarding process" [V, HERE release notes] | [U] | [U] | **Rejected**: card |
| **Mapbox Directions API, `driving-traffic`** | **100,000 requests/month free with a card, then US$2.00 per 1,000** [V, mapbox.com/pricing]; **without a card: a trial with 10,000 Directions requests/month and lower rate limits** [V, docs.mapbox.com sign-up guide] | **No** (trial) | **[U]**: traffic covers "supported geographies"; "Middle East" is listed, Lebanon is not named; "Requests to this profile revert to `driving` profile results for areas without traffic coverage" [V, Directions docs; traffic-data page]. With `depart_at`, the duration "is a prediction … based on historical travel data and live traffic" [V] | Product Terms (Oct 2025) §1.9: query only "in response to human user queries and human application interactions", no bulk or automated queries, no caching or storing; §2.10.1: "shall not export, download, cache or store results from any request to a Navigation API" [V]. No rule against showing Directions results beside a non-Mapbox map (that rule covers Studio styles only, §2.11) [V]. 300 requests/min [V] | **Primary**, if spike S-TRF-1 finds Lebanese traffic data |

**Decision:** the primary is Mapbox `driving-traffic`; the fallback is the free model of §3.4, which is always computed and is the only thing stored. `traffic.provider` defaults to `none` and becomes `mapbox` only after S-TRF-1 passes.

#### 3.6.2 Interface (`supabase/functions/_shared/traffic-provider.ts`)
```ts
export type TrafficPurpose = 'publish' | 'insertion' | 't_minus_15';   // no periodic 'live' purpose (critic pass)
export interface TrafficRequest {
  purpose: TrafficPurpose;
  tripId: string;                 // for the budget log only; never sent to the provider
  coords: [number, number][];     // [lng, lat], already rounded to 3 dp (PV-4), stop order; never a live position
  departAt: 'now' | string;       // 'YYYY-MM-DDThh:mm', local to the origin, for future departures
}
export interface TrafficResult {
  provider: 'mapbox'; totalDurationS: number; legDurationsS: number[]; fetchedAt: string;
}
export interface TrafficProvider {
  readonly id: 'none' | 'mapbox' | 'tomtom';
  durations(req: TrafficRequest, signal: AbortSignal): Promise<TrafficResult | null>; // null: off, over budget, timeout, error
}
```
- **Used as a ratio:** `traffic_ratio = clamp(totalDurationS / osrm_total_s(the same rounded coordinates), traffic.ratio_min 0.8, traffic.ratio_max 4.0)`; the hint times are `t_depart + Σ leg_duration_s × traffic_ratio` (+ dwell). Our own geometry and legs stay the stored truth; the provider's number is used once and dropped.
- **Mapbox call:** `GET https://api.mapbox.com/directions/v5/mapbox/driving-traffic/{lng,lat;…}?depart_at=<local ISO>&overview=false&steps=false&access_token=<secret>`, without `depart_at` for "now" [V, Directions docs]. Timeout 3 s, no retry. The token is restricted to what Directions needs, lives only in the Edge Function secret `MAPBOX_TOKEN`, never in the app bundle, and is rotated at handover.

*As built, Wed 9 Dec 2026 (B15 part 3b; decisions log):* `_shared/traffic-provider.ts` holds this interface and `noneProvider` only; `trafficProvider(setting)` returns it for every value, `mapbox` and `tomtom` included, until an adapter is built (X2), so a provider not built yet falls back to the free model silently, never as an error. An adapter calls out through `@cousj/net`'s `safeFetch` (08 §15.5): the origins its function may reach, HTTPS except an internal origin the function lists (OSRM's `http://osrm:5000` on the Docker network, loopback, `host.docker.internal`, a `.test` name), no redirect, 5 s, 1 MiB and the expected content type; a refusal names its reason and the host, never the path or the query, where the Mapbox token is.

#### 3.6.3 When it is called (each call follows a person's action, Mapbox §1.9)
| Purpose | The action | Coordinates sent | `depart_at` | Max frequency | Result used for |
|---|---|---|---|---|---|
| `publish` | the driver opens the publish or edit summary | home (3 dp), campus | the next occurrence's departure | 1 per quote; a series: 1 per rule edit, never per occurrence | the warning line of §3.5 |
| `insertion` | the driver opens a request or invite preview | current stops + the pin (3 dp) | the occurrence's departure | 1 per (request, 10 min) | "With typical traffic at that hour: arrival 08:06" (a plain time, S0-58) |
| `t_minus_15` | the driver taps **Start trip**, or opens the trip screen in [T−20, T+5] | remaining stops from the home pin (3 dp) | now | 1 per trip per 10 min | the first live ETA (its ratio is kept on the device for the trip, §5.6) and the late-risk push of §3.5 |

From-campus trips use `publish` and `insertion` only: no promise to protect. There is **no periodic call during the trip** (critic pass; Mapbox §1.9).

#### 3.6.4 Budget guard
- `traffic_api_usage` (new, schema `private`): `id bigint identity`, `called_at`, `purpose`, `trip_id`, `provider`, `http_status`, `ok boolean`. **No coordinates, no durations.** Retention 13 months (the cost table needs a year of counts).
- Before each call: this Beirut calendar month's count < `traffic.monthly_cap` (**9,000** on the card-free trial, 90 % of 10,000; 90,000 if a card is ever added); today's count < `traffic.daily_cap` (monthly cap ÷ days in the month × 1.5); the purpose is in `traffic.enabled_purposes`; the per-purpose rate limit above holds. At ≥ 80 % of the monthly cap only `t_minus_15` stays enabled. A refusal returns `null`, the free model is used silently, and `traffic_budget_exhausted` is logged (never shown).
- The console shows calls per day and purpose and a banner at 80 %.
- **Expected use** per to-campus occurrence: 1 (T−15) + 0–4 (previews) + about 0.2 (publish, amortised over a series) ≈ 1–5 calls. The trial's 10,000 a month covers about 2,000–10,000 occurrences; the demo needs well under 1,000 calls [I].

#### 3.6.5 Caching, storage and privacy
- No cache of provider results anywhere: no table, no KV store, no reuse across requests (Mapbox §1.9(v), §2.10.1; PV-3). The ratio lives in one HTTP response and then in the driver device's memory until the next call; passenger broadcasts carry only our own ETA seconds.
- Coordinates are rounded (PV-4); the request carries no user id; the call is made from our server with our token.
- Privacy notice and `docs/data-inventory.yaml` line: "To estimate traffic, our server sends approximate route points (about 100 m) to Mapbox when a driver publishes, previews a stop or starts a trip, without your name or account and never the car's live position. We store none of Mapbox's answers."
- Kill switch: `traffic.provider = 'none'` (admin setting, audited).

#### 3.6.6 Spike S-TRF-1 (before the adapter is built; the student opens the Mapbox trial account, Claude never signs up)
1. Pairs: Kaslik exit → CST (35.6195,33.9790 → 35.5620,33.8660 [V, research 11 round 2]), Dora → CST, Baabda → CST. Since the campus update, also one pair into each regional campus area (a Tripoli point → CLN, a Saida point → CLS, a Zahlé point → CZB), recorded for information only: coverage may differ outside Beirut, and where Mapbox has no traffic it returns the plain `driving` result, which the ratio clamp of §3.6.2 makes harmless.
2. For each: `driving` (no time); `driving-traffic` with `depart_at` next Tuesday 07:30 and 03:00; `driving-traffic` "now" on a weekday at about 07:45.
3. **Pass** if, for at least two of the three Greater Beirut pairs, `duration(07:30) ÷ duration(03:00) ≥ 1.15` and the 07:30 figure differs from `driving`: Mapbox then has at least historical Lebanese traffic.
4. Record the numbers in `docs/spikes/S-TRF-1.md` for the decision only (never loaded into the app).
5. **Fail** → `traffic.provider` stays `none`; the cost table says "not used: Mapbox has no Lebanese traffic data"; the time-of-day model carries every ETA.

#### 3.6.7 Cost-table justification (paste-ready)
> **Traffic-aware ETAs: Mapbox Directions API (`driving-traffic`), optional.** OSRM (self-hosted, free) gives free-flow times, and Beirut peak traffic is often twice as slow, so arrival promises benefit from a traffic estimate. CoUSJ calls Mapbox only at three moments a person starts (publishing a trip, previewing a stop, starting a trip), never stores its answers, never sends a live position, and caps its own usage. Mapbox's free tier is 100,000 requests a month with a card, or 10,000 on the card-free trial; the demo uses well under 1,000. **Cost: US$0.** With the provider switched off, over quota or down, the app falls back to OSRM × time-of-day factors calibrated on our own trips, so no feature depends on a paid service. Google (billing account required; its data may not be shown beside a non-Google map), TomTom (no live traffic for Lebanon) and HERE (payment method required at sign-up) were rejected.

### 3.7 When OSRM is unavailable
- Any quote, after 2 attempts: section 03 §3.7's fallback, **haversine × 1.4 at 30 km/h** (the research 04 §3.3 rule [V]), `estimated = true`, `provider = 'fallback'`; the trip gets `route_status = 'estimated'`, the map draws a dashed straight line with "Approximate route". The driver can still publish and accept (a demo must not stop because OSRM is down).
- `private.job_route_retry` replaces it with a real route within minutes of OSRM's return.
- Prices: a fallback `base_distance_m` can overstate the distance by a few per cent; settlement recomputes `seat_price` on the refreshed distance and `price_final = min(locked, …)` (section 03 §2), so a passenger never pays for the error.
- CO₂ and Impact USJ never use an estimated distance: the record is written at completion, after the retry (§8).
- Matching: §2.9.

### 3.8 Golden ETA cases (pgTAP `eta_golden.sql`; default factors; dwell 60 s)
| Case | Input | Expected |
|---|---|---|
| ETA-1 | Tue 6 Oct 2026, depart 07:20 from home, one leg home → CST of 1,200 s free-flow (Kaslik → CST, 20.3 km [V, research 11]) | factor 1.80 → 2,160 s → arrival **07:56:00**; promise 08:00 holds |
| ETA-2 | ETA-1 + a pickup: legs 480 s and 840 s (synthetic) | pickup 07:20 + 864 s = **07:34:24**; leaves 07:35:24; + 1,512 s = **08:00:36** → `breaks_promise` (36 s late); free-flow detour 480 + 840 − 1,200 = **120 s** → bucket 1, shown "+4 min" (ceil(120 × 1.80 / 60); a plain figure since S0-58) |
| ETA-3 | Sat 10 Oct 2026, depart 11:00, 1,200 s | factor 1.20 → **11:24:00** |
| ETA-4 | Tue, a leg starting 06:59:30, 1,200 s | the start-time rule uses 1.40 → 1,680 s → **07:27:30** |
| ETA-5 | Mon 26 Oct 2026 (the first Monday after the DST change, section 03 §1.5), depart 07:25 local | the factor is read in local time (1.80); the instant is 05:25 UTC |
| ETA-6 | a day in `holidays` (public holiday), 07:20 | factor 1.05 |
| ETA-7 | (campus update, 2 Oct 2026) Tue 6 Oct 2026, depart 06:30, one leg of 3,900 s free-flow (synthetic: a Beirut home to a regional campus such as CLN) | slices of 900 s: 06:30 × 1.40 → 06:51:00; × 1.40 → 07:12:00; × 1.80 → 07:39:00; × 1.80 → 08:06:00; the last 300 s × 1.80 → arrival **08:15:00** (without slices it would be 08:01:00) |
| ETA-8 | Tue, a leg of exactly 2,700 s starting 06:59:30 | not sliced (≤ 3 × 900 s): 1.40 → 3,780 s → **08:02:30** |

### 3.9 Acceptance checks (routing, ETA, traffic)
- **OSRM (step R-1):** RAM < 1.5 GB, route p95 < 500 ms, `/table` (61 points, one source row) p95 < 100 ms; golden routes within ± 10 %; every active campus's `location` snaps within `route.max_snap_m` and is reachable from a nearby place (the distances are recorded then and become the refresh check of §3.1).
- **T-PV2:** after the integration run, grep the OSRM container log, the Caddy log and the Edge Function logs for the first four decimals of every seed coordinate → 0 hits.
- **CI OSRM:** a service container built from the **whole Lebanon extract** (about 50 MB), cached between runs. The clipped extract planned before (`osmium extract --bbox 35.45,33.80,35.72,34.05`, Greater Beirut only) is dropped by the campus update of 2 Oct 2026, because the campus test cases route to Saida, Ras Maska and Zahlé.
- **Quotes (pgTAP):** an old `based_on_route_version` → `route_changed`; expired → `quote_expired`; a second use → refused; `route_quotes` JSON never has a `traffic` key; `svc.apply_route_recompute` never moves a `promised_at` earlier.
- **Traffic adapter (Deno, fake HTTP):** ratio clamped at 0.8 and 4.0; `null` on timeout; the guard refuses at the monthly and the daily cap; only `t_minus_15` above 80 %; a second `t_minus_15` call for the same trip inside 600 s refused; a request carrying a live position is impossible (the type has no such field); no coordinate or duration in the `traffic_api_usage` insert; rounding to 3 decimals applied before the request is built.

---

## 4. The map and the Navigate button

### 4.1 Stack and tiles
- **Library:** `@maplibre/maplibre-react-native` **11.4.0** (npm `latest`, published 19 Sep 2026 [V]). v11 is New-Architecture-only, needs `expo ≥ 54` and `react-native ≥ 0.80`, and cannot run in Expo Go, so the app uses a dev build [V, research 04 §1.1]. With Expo SDK 57 (`expo` 57.0.25 [V, npm]). Pin exact versions; the repo `CLAUDE.md` lists the banned v10 API names (PLAN §4.5).
- **Style:** `cousj-light` (section 07 §6 owns it), bundled as `assets/map/cousj-light.json`. Since Fri 2 Oct 2026 the id means **map style D, "calmed Google-like"** (S0-21): OpenFreeMap **Liberty** (code BSD-3, design CC BY 4.0, OSM data ODbL) with calmed colours, in the OpenMapTiles schema. It **replaces the earlier Positron fork** (the id is kept because sections 01, 05 and 07 reference it). The real overrides live in `ui-design/design/tools/map-lab/styles/variants.mjs`, variant D, and its renderer in the same folder; 07 §6.3 copies the values. What D does to Liberty, so the app build can check it: English labels; the Natural Earth raster (`ne2_shaded`), 3D buildings and the road-area pattern hidden (so the bundled style needs only the vector source, the glyphs and the sprite); soft green parks, clear blue water, white streets, pale warm arterials; POI icons faded to 55 % and POIs without a Latin name dropped; since S0-45 (Fri 2 Oct 2026) the POI, water, transit and street names are darkened so every map label passes 4.5:1 on every fill it can sit on (tokens v1.6, 07 §6.1, OQ-UI-22 settled; three rare spots are recorded exceptions, S0-48: a POI or transit name over water 3.64 / 3.63, woods drawn over a park 4.45 / 4.44, and the base map’s airport label 4.48 on woods and 3.58 on water, 07 §3.2.5). We control:
  - **English labels:** `["coalesce", ["get","name:en"], ["get","name:latin"], ["get","name"]]` (the OpenMapTiles schema carries `name:en` [V, research 04 §1.2]);
  - our overlay layers (route, our markers, campus outline, curated places), all added **above** the base style, in the order and with the ids of 07 §6.4 (the `cousj-*` overlay stack, which 07 owns; §4.2 and §4.5 use those ids);
  - the tile, glyph and sprite URLs (Liberty's published style points them at `tiles.openfreemap.org` [V, `liberty.base.json`]; the app replaces them from `map.*`).
- **Our markers are symbol layers** (S0-21), not native views: images registered with the wrapper's `<Images>` (07 §5.3), drawn by `symbol` layers above every base layer with `icon-allow-overlap: true` and `icon-ignore-placement: false`. MapLibre's placement then hides any base label that would collide with one of our markers, so a street or POI name never sits half-hidden under a pin. The map-lab renderer does exactly this and checks it (`__checkLabels`: no placed base label under a marker box); S-MAP-1 repeats that check on both platforms.
- **Attribution** (S0-21, binding): the text **"OpenFreeMap © OpenMapTiles Data from OpenStreetMap"**, always visible, placed **just above the sheet's top edge** on every map screen, **at every sheet height: peek, half and full** (it moves with the sheet; at full height it sits above the sheet's top edge over the strip of map still showing, as 05 §4.9 and 07 §5.3, §6.6 require), linking to openstreetmap.org/copyright [V, research 04 §1.3]. It stays the same on our self-hosted tiles, because the style itself comes from OpenFreeMap. About/Credits also says **"Map style adapted from OSM Liberty (CC BY 4.0)"**. *Amended Sat 10 Oct 2026 (S0-66):* drawn and confirmed on the S3-MapSheet board 8 above the sheet's top edge and 8 from the end edge, in the phone's own face, moving with the sheet; the four map controls (07 §5.3: zoom in, zoom out, fit route, locate) sit above the attribution and hide at full height.
- **Tile source** `map.tiles_source` (public app setting, read at launch): `self` (the v1 default in every deployed environment, section 01 AR-6) or `openfreemap` (emergency fallback, no SLA). `self` = `pmtiles://https://tiles.<domain>/lebanon-<date>.pmtiles`, an **OpenMapTiles-schema** extract of Lebanon built by Planetiler (Apache-2.0) from the same Geofabrik PBF as OSRM (`tiles:build`), served by Caddy with HTTP Range, with self-hosted glyphs and sprites (no third-party request, so no IP or viewport leak [research 04 §1.3]). Keeping one schema means the same `cousj-light` style (D) works on both sources; only `map.tiles_url`, `map.glyphs_url` and `map.sprite_url` change. MapLibre Native supports `pmtiles://` [V, research 04]; the pass-through in the React Native wrapper and Planetiler's PMTiles output are **[U] → spike S-MAP-1** (step M-1); the fallback is `go-pmtiles serve` as an XYZ source (section 01 §9.3).
- **Offline:** MapLibre's ambient cache; without tiles, the trip screen still shows the stop list (§4.3).

### 4.2 Layers on the map screens (Trip detail, Search results, Find passengers, Trip day, the Pin picker; S0-32)
Every map screen is a full map with a **three-height sheet** (peek, half, full) that has a visible grabber **and** an expand/collapse button (never drag-only), with the main action pinned outside the sheet; the driver row is visible already at peek (S0-32; 05 and 07 §5.10 draw it). This section only says what the map draws and how the camera treats the sheet. *Amended Sat 10 Oct 2026 (S0-66; the S3-MapSheet board; 05 §4.9 and 07 own the screens):* the map screens are M17, M23, M26, M28 and M36. The sheet and the `ActionBar` under it are **one white slab** (`#FFFFFF`, with a 1 dp line `#DCDCE6` between them): the bar sits above the sheet in z-order and the sheet's content scrolls under it; the bar is 104 dp on Android (12 + the 56 dp button + 12 + the 24 dp gesture area) and 102 pt on the iPhone (12 + 56 + the 34 pt home indicator), and it stays below the sheet at every height. On the iPhone the sheet is our own opaque sheet (`@gorhom/bottom-sheet`), not iOS 26's floating glass sheet. The grabber is Material 3's drag handle on Android (32 × 4 dp, centred in a 48 dp handle row) and the system grabber on the iPhone; the 48 dp expand/collapse chevron sits in the handle row's top-end corner on all five screens. The heights (H1 "Fitted peek"): the **peek** fits its content and ends under the driver row (152 above the bar on both phones for the passenger's to-campus trip: the 48 handle row, the 16 label row, the 28 value row, 4, the 56 driver row; it grows by a booked passenger's status line and with text size; the other screens' peeks follow the same rule with their own content); **half** puts the sheet's top at mid-screen (Android 400 of 800, iPhone 426 of 852); **full** puts it under the back button and the attribution (Android 120, iPhone 150). The S0-32 drafts' taller heights (peek 206, half 396, full 520) were not chosen.

**Marker shapes** (S0-21; our own set, sizes and tokens in 07 §5.3; **never a circle–line–square motif**):

| Marker | Shape |
|---|---|
| Driver start (the driver's end of the route) | navy circle with a white car glyph and a white ring |
| My pickup (or my drop-off) | teal teardrop, tip on the point |
| Another rider's stop | white circle with a navy ring and the stop number |
| Campus | navy teardrop with a white school glyph |

Layer ids, their order and where they sit relative to the base style are **07 §6.4's** (the `cousj-*` overlay stack; campus update, 2 Oct 2026: this table used its own ids before, `route-casing`, `route-line`, `stops`, `stop-labels`, `driver`, `me`). Every overlay is added **above** the base style; the route is not slid under the base labels: `cousj-route-barrier` (07 §6.4 item 4) drops the base labels the route would cross, so no street name is drawn over or under it. Where this table and 07 §6.4 differ, 07 wins. This table only says what each layer carries.

| Layer (07 §6.4) | Source | Look | Content |
|---|---|---|---|
| `cousj-route-casing`, `cousj-route` | GeoJSON `trip-route` (the stored `trips.route_line`) | line, 7 px casing + 4 px brand colour; **dashed** when `route_status = 'estimated'`; placement as 07 §6.4 (above the base style, with `cousj-route-barrier`) | the current route |
| `cousj-route-alt-casing`, `cousj-route-alt` | the other candidates' stored route lines (Search results only) | grey (07 §6.4) | the other drivers' routes |
| `cousj-route-passed` (Core since S0-58; was X2) | the part of `trip-route` already driven, on the driver's device | 07 §6.4 | the passed route |
| `cousj-departure-pin` | GeoJSON `trip-stops` (the `origin` stop) | symbol: driver start shape above; the driver's end of the route labelled "Start" or "End", never "Home" | the driver's end of the route |
| `cousj-stops` | GeoJSON `trip-stops` (the other riders' `pickup` / `dropoff` stops) | symbol: the numbered white circle | one feature per stop |
| `cousj-my-pickup-pin` | GeoJSON `trip-stops` (the viewer's own stop) | symbol: the teal teardrop, drawn last (on top) | my pickup or drop-off |
| `cousj-campus-pins`, `cousj-campus-block` (07 §5.3 `CampusMarker`, §6.4 item 5; one `cousj-campus-marker` here until Fri 2 Oct 2026) | GeoJSON `trip-stops` (the `destination` or `origin` campus stop) | symbol: the campus teardrop; its chip ("CST by 07:55") is in `cousj-chips` | the trip's campus (never clustered on a trip map) |
| `cousj-request-pins` | the passenger request pins of 03 `search_passenger_requests` (Find passengers, M28, driver view only) | symbol; the shape is 07 §5.3 `RequestPinMarker`, still open (07 OQ-UI-9; 05 M28 proposes the numbered white circle); this section adds no shape | open request pins |
| `cousj-chips` | same sources | symbol; **each chip is an image** (S0-46, Fri 2 Oct 2026) drawn on the phone in its own font (SF Pro on iOS, Roboto on Android) and placed as an icon with the markers' rule: it always draws and takes part in the collision, so base labels under it are dropped and the campus labels give way to it (the side is chosen on the device, 07 §6.4); the pill look, sizes, caching, pixel ratio and the short chip wording are 07 §6.4's ("07:44", a plain time since S0-58, "CST by 07:55", the request pins' "07:40", the live car's "Karim H. · 3 min"). Until S0-46 the chips were `text-optional: true` text in the map's Noto Sans | the time beside each stop and the campus. The fuller text (participants: "1 · Maya K. · 07:34"; others, search detail or an open route: "Stop 1 · 07:34"; the campus: "{campus short name} · {ETA} (by {promise})", e.g. "CST Mar Roukoz · 07:56 (by 08:00)") is the stop list's and the accessibility labels' (§4.3) |
| `cousj-driver-live` (Core since S0-58; was X2) | `LayerAnnotation` (an animated GeoJSON point, research 09 §4 [V]); not `Marker`, which is a native view and slow for a moving dot [V] | `DriverLiveMarker` (07 §5.3, S0-43): the top-down navy car, 28 × 40 dp, `icon-rotate` from the bearing (map-aligned, it turns with the road), `map.stale` grey after 60 s; until the section 2 round 2 review (Fri 2 Oct 2026) this row said "16 px dot + heading wedge; grey and hollow when stale" | the live position |
| `UserLocation` (MapLibre component, no layer id; last in 07 §6.4) | MapLibre `UserLocation` | | **only if** location permission is already granted; this screen never asks for it (Apple 5.1.2(i) [V, research 09 §2.2]) |

- **The campus point** of a stop is `campuses.location`, the reference point of the campus list (`ui-design/docs/design/campuses.md` §1). **None of these points is a gate**; until USJ names a drop-off gate per campus (OQ4-5), trips end at that point and Navigate goes there. CLS's mapped OSM gate is shown only as a hint, never as the stop [I, campuses.md Q1].
- **Camera and the sheet:** the camera's bottom padding is the sheet's current height plus the attribution line, so the route is never fitted under the sheet; at peek and half the route is fitted once per height change (a jump, not a flight, with Reduce Motion on); at full height the camera does not move. *Amended Sat 10 Oct 2026 (S0-66):* the bar under the sheet is opaque and stays at every height, so the sheet's current height here is counted from the screen's bottom edge, the bar included; on the S3-MapSheet board the camera's move is drawn as a pan that keeps the pickup in the uncovered part (05 §4.9).
- **Camera:** fit the route and stops once (48 px padding, plus the sheet as above); re-fit only when the driver dot leaves the padded viewport; no follow mode, no trail (battery, research 09 §4).
- **Stop labels:** a stop's `label` is set at insertion: the curated place name if the pin is a `places` row, otherwise the nearest OSM locality from the imported place nodes ("Jal el Dib"; 1,855 place nodes with names [V, research 04 §2.3]).
- **ETAs on the map:** before the trip, `planned_eta_at` (model); during the live share, the live ETA of §5.6 replaces it for the stops ahead, labelled "live".
- **Status line** (text plus an accessibility label; amended Thu 8 Oct 2026, S0-58, the passenger's states and their timing are §5.6.1's): "Approximate route" · "Ride hasn't started yet" · "On the way · live" · "Running late · at CST about 08:01" · "Live location not shared for this trip" · "Last position 3 min ago" · "Sharing ended" · "Sharing ended (time limit)" · "Arrived". Until S0-58 the list had "Waiting for the driver to start", "Updated 8 s ago", "Last update 1 min ago" and "Sharing paused".

### 4.3 Accessibility (WCAG 2.2 AA)
- The map never carries information alone: in the sheet, a **stop list** shows number, name (participants), label, planned time, live ETA and status; it is the screen-reader path. The map view has one summary label: "Route to {campus short name}, {n} stops, arrival about {time}", e.g. "Route to CST Mar Roukoz, 3 stops, arrival about 07:56" (S0-58: a screen reader says "about" for a single estimate and "between … and …" for the pickup range).
- A stale position is grey **and** says so in text. Touch targets are at least 44 × 44 pt (above 2.5.8's 24 × 24 CSS px minimum).

### 4.4 Navigate (APP-CONCEPT « Naviguer »)
Shown to the driver only, on the trip screen, from 15 minutes before departure until arrival. It opens a sheet: **"Google Maps — all N stops"** and **"Waze — next stop: {label}"**. We build no turn-by-turn navigation ourselves.

**Other navigation app (Android only; added Wed 7 Oct 2026, ADD-TECH):** on Android the sheet has a third row, **"Other app: next stop"** (the copy of 05 M37, which owns screen text). It sends the next remaining stop through Android's standard `geo:` intent (`ACTION_VIEW` with `geo:0,0?q=LAT,LNG(label)` [V, https://developer.android.com/guide/components/intents-common]), so any installed map app can take it, open-source ones included [I], and Android shows its own app chooser. It takes one stop, like Waze, and its label is the fixed text "Next stop", never a name. iOS has no system-wide equivalent [I], so the row is Android-only.

#### 4.4.1 What each app accepts (verified)
| Target | Form | Several stops? | Evidence |
|---|---|---|---|
| Google Maps, universal URL (Android and iOS, app or browser) | `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG&waypoints=LAT,LNG%7C…&travelmode=driving&dir_action=navigate` | **Yes:** "up to three waypoints supported on mobile browsers, and a maximum of nine waypoints supported otherwise", in the order given; "Waypoints are not supported on all Google Maps products; in those cases this parameter will be ignored". No API key; 2,048-character limit; `dir_action=navigate` starts turn-by-turn when the origin is left out (it defaults to the device location) | [V] developers.google.com/maps/documentation/urls/get-started (updated 24 Sep 2026) |
| Google Maps Android intent `google.navigation:q=` | one destination | no | [V] android-intents page (updated 26 Feb 2026) |
| Google Maps iOS scheme `comgooglemaps://?saddr=&daddr=` | one `daddr` | none documented | [V] ios-urlscheme page |
| Waze | `https://waze.com/ul?ll=LAT,LNG&navigate=yes` | **no:** the documented parameters are `ll`, `q`, `favorite`, `navigate`, `z` and `utm_source` | [V] developers.google.com/waze/deeplinks (updated 1 Jun 2026) |
| Any Android map app, standard intent (added Wed 7 Oct 2026, ADD-TECH) | `geo:0,0?q=LAT,LNG(label)` with `ACTION_VIEW` | **no:** one point | [V] developer.android.com/guide/components/intents-common |

So the universal Google URL is the only documented way to hand over every stop; Waze gets the **next stop only**, and the driver taps Navigate again after each stop.

#### 4.4.2 URL builders (`app/src/trip/navigate.ts`, pure and unit-tested)
```ts
export type NavStop = { lat: number; lng: number; label: string };
const fmt = (s: NavStop) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`;

// remaining = get_navigation_stops(trip) (section 03 §4.7) minus the stops passed on this device, in route order;
// the last one is the final destination (campus or the driver's end)
export function googleMapsUrl(remaining: NavStop[], browserOnly: boolean): { url: string; covers: number } {
  if (remaining.length === 0) throw new Error('no_stops');
  const maxWaypoints = browserOnly ? 3 : 9;
  const slice = remaining.slice(0, maxWaypoints + 1);        // never skip a stop: if truncated, the route ends at the last included stop
  const dest = slice[slice.length - 1];
  const q = new URLSearchParams({ api: '1', destination: fmt(dest), travelmode: 'driving', dir_action: 'navigate' });
  if (slice.length > 1) q.set('waypoints', slice.slice(0, -1).map(fmt).join('|'));  // encoded as %7C and %2C
  return { url: `https://www.google.com/maps/dir/?${q.toString()}`, covers: slice.length };
}

export function wazeUrl(next: NavStop): string {
  return `https://waze.com/ul?ll=${next.lat.toFixed(5)}%2C${next.lng.toFixed(5)}&navigate=yes&utm_source=cousj`;
}
```
```ts
// Android only (added Wed 7 Oct 2026, ADD-TECH): any installed map app takes the next stop through the standard geo: intent;
// the label is fixed text, never a member's name
export function geoIntentUrl(next: NavStop): string {
  return `geo:0,0?q=${next.lat.toFixed(5)},${next.lng.toFixed(5)}(Next%20stop)`;
}
```
- With at most 4 passenger stops plus the campus (seats ≤ 4), the app path covers every stop; the browser path covers the first 4 and the sheet says "Opens the first 4 stops; tap Navigate again for the rest".
- **Is the app installed?** iOS `Linking.canOpenURL('comgooglemaps://')` and `('waze://')` need `LSApplicationQueriesSchemes = ["comgooglemaps", "waze"]` in `ios.infoPlist`; Android 11+ package visibility needs `<queries>` for `com.google.android.apps.maps` and `com.waze` (a small config plugin) [I; spike S-NAV-1]. If detection fails, assume the browser path (it never drops a stop).
- **"Passed" stops** leave `remaining` when the driver's device sees the stop within 150 m for ≥ 30 s (live task, §6.1), when the driver taps "Next stop" in the stop list, or when section 03 marks the passenger on board or absent. The server never receives a position for this.
- **Privacy:** handing the stops to Google or Waze is the driver's own action; the sheet says "Opens {app} with your trip's stops".
- **Fallbacks:** neither app → the Google URL opens in the browser (documented behaviour [V]); `Linking.openURL` throws → toast "Couldn't open navigation" and a **Copy stops** action (labels + coordinates); the in-app map stays available.

#### 4.4.3 Acceptance checks (map and Navigate)
- Unit: 1 stop (no `waypoints` parameter); 5 stops, app path (4 waypoints + campus); 5 stops, browser path (3 waypoints + the 4th stop as destination, `covers = 4`); encoding of `|` and `,`; URL length < 2,048; Waze coordinates; the `geo:` URL (5 decimals, the fixed label "Next stop", no name; added Wed 7 Oct 2026, ADD-TECH).
- Spike S-NAV-1 on the borrowed Android (Google Maps and Waze installed): 4 waypoints appear in order and guidance starts; on the iOS simulator (no Google Maps app) the browser path opens; on the borrowed Android, **Other app** opens the system chooser and a map app shows the stop (added Wed 7 Oct 2026, ADD-TECH); a short clip for the docs.
- Spike S-MAP-1: `pmtiles://` source renders in the RN wrapper on Android and on the iOS simulator; style D (`cousj-light`) loads with only the vector source, glyphs and sprite; English labels; the attribution text of §4.1 visible above the sheet at peek, half and full height; no base label placed under any of our markers (the map-lab `__checkLabels` check, run on device screenshots).
- Home map (§4.5): unit tests on the camera rule (the centre is rounded to 2 decimals; no feature of the member's own pins in any Home source); a Maestro run with location never granted shows the campuses and never shows the OS location prompt.
- Maestro: the trip screen shows the route, numbered stops and the stop list; VoiceOver/TalkBack read the summary label.

### 4.5 The Home map (layout A, S0-31, S0-33)
Home is **a full-screen map of the member's area with the USJ campuses on it**, and the **"Where to?"** card over it (05 M11, M22 draw the card): pick a campus (recent ones first), set the time and the pickup, see the drivers already making that trip (a `search-trips` call, §2.5); **"Offer a ride"** for drivers. It **looks** like a taxi app but **works** as a carpool (S0-33): a passenger only joins trips drivers already make, and a driver is never dispatched. The map reflects that.

**What the Home map draws**
| Layer | Source | Look | Content |
|---|---|---|---|
| `cousj-campus-labels`, `cousj-campus-pins`, `cousj-campus-block` (07 §6.4 item 5's ids, here fed by the Home source; one `cousj-campus-marker` here until Fri 2 Oct 2026) | GeoJSON source `campuses` from the rows with `active = true` (public reference data), **clustering on** (`cluster: true`, `clusterRadius` 32, `clusterMaxZoom` 14, the cluster property `mask`, the sum of the members' `bit`s, which names the member set whatever the merge order: 07 §6.4's values, S0-47; `codes`, the joined codes, until the section 2 round 2 review; this section proposed a 40 px radius before); the pins show the unclustered features | the campus marker of §4.2 (navy teardrop, school glyph, 07 §5.3 `CampusMarker`) with its short name as a **chip image** in the phone's font ("CSM Medical Sciences", S0-46), tried right, left, above, below or not drawn (it gives way to every layer of ours above it); **symbol** layers above the base style (07 §6.4) | every active campus |
| `cousj-campus-cluster` (07 §6.4's id, S0-47; was `cousj-campus-clusters` here, and `campus-clusters` before) | the clustered features of the same source | one navy campus teardrop (`map.pinCampus`) with a white count ("3"; "9+" for ten or more), and the chip "3 campuses · CSM, CSH, CIS" in `cousj-campus-labels`, the codes in the campuses' display order (above three campuses the count only, "5 campuses"), both images in the phone's font, drawn before the source is added (07 §6.4 "Chip images") | campuses that would overlap on screen, such as CSM, CSH and CIS, about 300 m apart on Rue de Damas (campuses.md Q5); they split into three pins with their own labels as the map zooms in (nothing is clustered from z15 on); a tap zooms to the level where the cluster splits (07 §6.6) |
| `UserLocation` (MapLibre component, no layer id) | | | **only if** location permission was already granted elsewhere; Home never asks for it (05 §10.1) |

**Clustering confirmed (S0-47, Fri 2 Oct 2026):** campus pins group when they crowd and split on zoom, with 07 §6.4 item 5's layers and values (`cousj-campus-labels`, `cousj-campus-pins`, `cousj-campus-cluster`, `cousj-campus-block`; `clusterRadius` 32, `clusterMaxZoom` 14), so the three Rue de Damas campuses never stack half-hidden at the Home zoom. They stay three campuses in matching, caches, geofences and the "Where to?" list (OQ4-11). *Record:* until S0-47 this paragraph read: 07 §6.4 has no Home layers yet; the two rows above are to be added there by 07's owner (`cousj-campus-clusters` directly above `cousj-campus-marker`); until then these ids and 07 §6.4's order rule apply.

What it **never** draws: another member's pin, a driver's position or start point, any "cars near you" layer, or a route before the member has picked a campus. Drivers are not dispatched, so their positions have no use on Home (S0-33), and a map of everyone's starting points is the bulk-pin risk of 08 AC-02. The member's **own** saved pins are not drawn on Home either: the first screen never shows the member's precise home pin without the member asking for it (a screenshot or a shoulder could show where they live). The pin appears only once the member opens "Where to?" and picks or confirms it.

**The default camera** (when Home opens), in order:
1. **The member's area from their own recent pin:** if the pin picker's Recent list (05 M17) has a pin, the camera centres on that pin **rounded to 2 decimals** (about 1.1 km), with no marker at it, and fits that point together with the member's most recent campus (the first row of `get_my_recent_campuses()`, 02 §7.1, which is also the first row of the "Where to?" list), zoom clamped to 9–13 [I]. The view shows the member's area and the nearest campus without pointing at a door.
2. **Else, if location permission is already granted** (from an earlier "Use my location"): the last known position (`getLastKnownPositionAsync`, no new request), rounded the same way, fitted with the nearest active campus; the `UserLocation` dot is shown, since the OS permission is the member's own consent.
3. **Else** (a new member, nothing granted): the camera fits **every active campus** (Lebanon from Ras Maska to Saida and Zahlé), with no user position at all. Picking a campus then fits that campus [I; whether a new member should rather start on Greater Beirut is OQ4-12].

In every case the camera's bottom padding is the "Where to?" card's height plus the attribution line (§4.1), so no campus sits under the card. The camera centre and zoom are never sent to the server and never logged.

**After the member picks a campus:** the camera fits that campus and, once chosen, the member's pin; the search results then open as the map screen of §4.2 with its three-height sheet. The campus list order is the app's (05 M22, 07 `CampusPicker`): the member's recent campuses first (`get_my_recent_campuses()`, 02 §7.1), then the other active campuses by `campuses.sort` (02 §6.2.1). *Amended Sat 28 Nov 2026 (B30; decisions log): the second group, "All campuses", lists every active campus by `campuses.sort`, the recent ones too (05 M22, the S6-WhereTo board, S0-90).* The list is not reordered by distance; whether it should be is OQ4-14 (default: `sort`).

**Accessibility:** the Home map has one summary label, "Map of your area with {n} USJ campuses"; the "Where to?" card is the screen-reader path (a campus list, a time, a pickup), so nothing on Home needs the map.

---

*As built Thu 24 Dec 2026 (B14, §4.5 rule 2):* a last known position more than 0.5° from its nearest campus is ignored (rule 3 applies): one frame cannot show both at zoom 9.

## 5. Live location (core since Thu 8 Oct 2026, S0-58; was extra 2)

### 5.1 Policy (amended Thu 8 Oct 2026, S0-58)
- **Every trip, to or from a campus: live sharing is required, as a condition of offering rides** (S0-58; until then only to-campus trips required it, because they carry a latest-arrival promise). The publish flow shows the disclosure of §5.8 (05 M38) only when the driver has no current `live_location@v2` consent (the first publish, a new text version, or after a withdrawal); the grant is one standing `consents` row (`purpose = 'live_location'`, `action = 'grant'`, the text version, `live_location@v2` since S0-58, 08 owns the texts), not tied to a trip or series (02 §6.1.7 has no such column). Without it, `publish_trip` (either direction) raises `live_consent_required`. Legal basis: necessary to run the trip the driver offers (08 records it, with a DPIA note for the DPO). See open question OQ4-1.
- ~~**From-campus trips:** optional, a toggle "Share my live position with my passengers" (default on), same consent row.~~ Retired Thu 8 Oct 2026 (S0-58): a from-campus trip requires sharing like every trip.
- **Starting:** only the driver's tap on **Start trip** (the app in the foreground), accepted from `departure_at − 15 min` (`live.start_offset_s` 900). The tap calls section 03's `start_trip` (TR-3), then `start_live_session`, then starts the location task. The T−15 push deep-links to that screen but never starts sharing by itself: Android does not allow a location foreground service to start from the background, and expo-location throws `ForegroundServiceStartNotAllowedException` if tried [V, research 09 §1.1, research 12 §0.3]; Google Play requires a user-initiated start [V, research 09 §2.1].
- **If the driver never starts** (or refuses the OS permission, or loses signal): the trip still runs (03 TR-3), and passengers see "Ride hasn't started yet" (no Start trip tap), "Live location not shared for this trip" (the permission or precise location refused, so no session) or "Last position 3 min ago" (signal lost, §5.7); late arrival falls back to the driver's tap (§6.4). The driver's T−15 reminder (`reminder.t15`, 03 §3.20) already deep-links to **Start trip**; there is no extra push (critic pass: the earlier "reminder at departure + 5 min" had no event in the catalogue). **No penalty** for any of these (S0-58): only the arrival promise counts (§6.3), and there is no late-start penalty.
- **Who sees it:** the passengers of that occurrence with a `confirmed` or `boarded` booking, while the session is active. Nobody else; staff never (PV-5).
- **Withdrawal** (amended Thu 8 Oct 2026, S0-58): there is **no Stop or Pause button** during a trip; sharing ends only by the stop rules of §5.7. Withdrawing the standing consent in the privacy centre blocks future publishes; a published trip not yet started asks again at **Start trip** (05 M38, before `start_live_session`), and a driver who declines there drives the trip without sharing (passengers see "Live location not shared for this trip"). Until S0-58 a **Stop sharing** control was always on screen and ended the session (`driver_stop`).

### 5.2 Session lifecycle
`live_sessions` (section 02 table 38): `id uuid` (also the topic suffix), `trip_id`, `driver_id`, `consent_version`, `started_at`, `expires_at`, `ended_at`, `end_reason live_end_reason`. No geographic column (DM-10).

| RPC (client, SECURITY DEFINER, section 03 template) | Caller | Guards | Effect |
|---|---|---|---|
| `start_live_session(p_trip_id, p_client_request_id)` | the trip's driver | section 03 §3.16: trip `boarding` or `in_progress`; `now() ≥ departure_at − 15 min` (`live_not_open_yet`); a current `live_location` consent (`live_consent_required`; after a withdrawal the app shows M38 again first, §5.1); `features.live_location` (the core privacy kill switch, ON from B38a: the one stated exception to "Core never branches on flags", S0-58); one active session per trip (an older one is ended) | inserts a session with `expires_at = least(coalesce(latest_arrival_at, planned_arrival_at) + 30 min, started_at + 2 h)` (section 02 §6.10.1, section 03 §3.16); emits `live.started` (in-app only; the passengers' push is `trip.started`, section 03 §3.20); returns `{session_id, topic: 'live:<uuid>', expires_at}` plus, from this section, the campus `geofence`, the stops and the `live.*` / `arrival.*` settings |
| `stop_live_session(p_session_id, p_reason)` | the driver's task (no Stop button since S0-58) | active | `ended_at`, `end_reason` (`last_dropoff` only; `driver_stop` and `app_closed` stay in 02's enum but are not sent in v1, 03 §3.16); passengers see "Sharing ended" |
| `private.job_stop_expired_live_sessions(p_now)` (section 03 §6, a sub-step of the `trip-tick` job, every minute) | pg_cron every minute | `expires_at ≤ p_now`, or the trip arrived, completed, cancelled or interrupted | `cap` (passengers see "Sharing ended (time limit)"), `trip_completed` or `trip_cancelled` (also for an interrupted trip, S0-58) |
| inside the roster-changing RPCs (03) | a passenger cancelled, blocked or removed while a session is active | | the session ends with `roster_changed`; on that status broadcast the driver's task calls `start_live_session` again (only an HTTP call: the location task and its foreground service keep running) and switches to the new topic (amended Fri 25 Dec 2026, 03 §3.16: not on a `from_campus` trip with no passenger left who can watch: sharing ends there, no restart is asked and `start_live_session` refuses; a suspension or ban may still send one, which is refused). A new topic is the only instant revocation, because Realtime keeps a connection's authorisation until its JWT expires [V, research 09 §3.2] |

### 5.3 Platform configuration (Expo SDK 57, expo-location 57.0.24 [V, npm, 17 Dec 2026])
*Amended Thu 17 Dec 2026 (B38a client part 1, ADR 0019; the coordinator's decision, matching CLAUDE.md and Q8b): **foreground only on both platforms.** `isIosBackgroundLocationEnabled` is `false` and the iOS build has no `UIBackgroundModes: location` (native-guard refuses it, 08 L-2), so on iOS sharing runs while the app is in front, through a foreground `watchPositionAsync` (expo-location's iOS task refuses to start without that mode), and the task is Android's; when the driver leaves the app, the passengers see "Last position … ago" (§5.7's failure state, no penalty) until the driver returns. Android's foreground service keeps the process alive once the driver has tapped Start trip in front. `isAndroidForegroundServiceEnabled: true` adds `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION`, which 08 §16.2 lists from B38a; the student allowed both in `cleartext-guard` (#427).*
`app.config.ts` (from research 09 §1.4, English strings):
```ts
["expo-location", {
  // no locationWhenInUsePermission: the iOS prompt text is 05 §10.1's (ios.infoPlist), which also names the pin use
  motionUsagePermission: false,                  // no motion purpose string: the app uses no motion API
  locationAlwaysAndWhenInUsePermission: false,   // never ask for Always
  locationAlwaysPermission: false,
  isIosBackgroundLocationEnabled: false,         // no UIBackgroundModes: location (08 L-2; amended 17 Dec 2026)
  isAndroidBackgroundLocationEnabled: false,     // never ACCESS_BACKGROUND_LOCATION
  isAndroidForegroundServiceEnabled: true,       // FOREGROUND_SERVICE + FOREGROUND_SERVICE_LOCATION
}]
```
Starting the task:
```ts
await Location.startLocationUpdatesAsync(LIVE_TASK, {
  accuracy: Location.Accuracy.High,
  timeInterval: 10_000,              // Android: at most one fix every 10 s
  distanceInterval: 0,               // both platforms: a stopped car must still get fixes, or the dwell never completes [V, research 12 §0.3]
  deferredUpdatesInterval: 10_000,   // iOS: background deliveries batched every 10 s
  activityType: Location.ActivityType.AutomotiveNavigation,
  pausesUpdatesAutomatically: false, // iOS native default is true, and a pause ends When-In-Use access [V, research 09 §1.3]
  showsBackgroundLocationIndicator: true,
  foregroundService: {
    notificationTitle: "Sharing your location with your passengers",
    notificationBody: "Until you arrive (2 hours at most). Tap to open the trip.",
    killServiceOnDestroy: true,      // swiping the app away stops sharing
  },
});
```
- **Never re-register the task with partial options:** a re-register resets every option it omits to the source defaults, which turns iOS auto-pause back on just as the car stops [V, research 12 §0.3]. There is no "approach mode".
- **Checked before `start_live_session`:** location services on; foreground permission granted and **precise** (else `live_precise_required`: "Turn on precise location to share"); Android 13+: `POST_NOTIFICATIONS` requested, otherwise the service notice shows only in the Task Manager [V, research 09 §1.2]. If the driver refuses, the trip still runs without sharing and passengers see "Live location not shared for this trip" (§5.1; no penalty, S0-58).
- **CI guards:** the build fails if the merged `AndroidManifest.xml` contains `ACCESS_BACKGROUND_LOCATION`, or if app code calls `requestBackgroundPermissionsAsync` or `startGeofencingAsync` [research 09 §1.4].
- `TaskManager.defineTask` at global scope; the task builds its own Supabase client at module scope, refreshes the session itself and calls `supabase.realtime.setAuth(token)` after each refresh (the default access token lasts 1 h and Realtime disconnects at expiry [V, research 09 §1.4]).
- Background location needs a development build, not Expo Go [V, research 09 §1.1]. Without an Apple team, iOS is shown in simulator videos (`xcrun simctl location … start`, Maestro `travel`) [V, research 09 §5].

### 5.4 Cadence, throttle and payload
| Item | Value |
|---|---|
| OS sampling | every 10 s (Android `timeInterval`); iOS continuous with no distance filter, delivered every 10 s |
| Fixes used | accuracy ≤ 100 m for the broadcast; ≤ 50 m for arrival detection; `mocked` fixes are flagged, not dropped |
| Broadcast throttle | send when ≥ 5 s since the last send **and** (moved ≥ 20 m **or** 30 s since the last send, as a heartbeat) |
| **Start-zone mask** | while the car is within `live.start_mask_m` (250 m) of where sharing started, broadcasts carry `status: 'starting'` **without coordinates**: sharing may start at home at T−15, and the home stays hidden. Lifted only once the car leaves the zone. Meanwhile the car is hidden on the passengers' map, but their status already reads "On the way · live" and their pickup range is live (S0-58; was "Your driver hasn't left yet") |
| Payload (`v: 2`, S0-58; `v: 1` carried only the next stop's ETA) | `{v, seq, ts, status: 'starting' \| 'moving' \| 'arrived', lat, lng, acc, hdg, eta: {stops: [{seq, s}], campus_s, src: 'model' \| 'pace' \| 'traffic'}}`, about 200 bytes; `eta.stops` = every remaining passenger stop in route order (at most 4), each with its ETA in seconds like `campus_s`, so every passenger has a live pickup (or drop-off) ETA for the range of §5.6.1; every stop and its planned time are already visible to everyone in the car, so nothing new is revealed; `campus_s` to-campus only; `lat`/`lng` rounded to 4 decimals (≈ 11 m [V, research 09 §3.3]), `acc` in 10 m steps, `hdg` in 15° steps, no speed, no altitude; `lat`, `lng`, `acc` and `hdg` absent while `starting`, `eta` always sent |
| Channel | Supabase Realtime **Broadcast**, private topic `live:<session uuid>`, `config: { private: true }`, "Allow public access" off. Client broadcasts are not stored [V, research 09 §3.1]. Never "Broadcast from Database" for positions (those rows are kept 72 h to 4 days [V]) |
| Capacity | Supabase Free: 200 concurrent connections and 100 msg/s, so about 40–50 shared trips at once; a self-hosted stack has no plan quota [V, research 09 §3.3] |

### 5.5 RLS on `realtime.messages` (section 02 §7.2 owns the SQL)
- `SELECT` on topics `live:*` when `private.rls_live_topic(topic)`: `private.rls_can_watch_live` (a confirmed or boarded passenger while the session is active) and no block between the viewer and the driver, in either direction, or the driver sending; `INSERT` when `private.rls_can_send_live(…)`. Each policy checks its own topic prefix, because policies are OR-combined and a chat policy must never open a `live:` topic [research 09 §3.2]. No staff branch.
- pgTAP matrix: confirmed or boarded passenger ✓; a passenger blocked by the driver, or who blocked the driver ✗; pending, declined or cancelled passenger ✗; another trip's passenger ✗; driver send ✓; stranger ✗; admin ✗; expired session ✗; malformed topic ✗.

### 5.6 Live ETA
Inside the driver's task, every `live.eta_refresh_s` (60 s) or after moving `live.eta_refresh_move_m` (500 m), `POST eta-live {session_id, pos: {lng, lat} (5 dp), remaining_seqs}`:
1. verify the caller is the session's driver and the session is active;
2. OSRM `/route` from the position to the remaining stops (`overview=false`) → legs;
3. **X2 only** (once B64 wires the traffic hint into this core function; until then, and whenever `traffic.provider = 'none'`, this step is skipped): to-campus only, on the session's **first** call (the Start trip tap) and if the provider is on: the `t_minus_15` call of §3.6.3 with the home pin and the stops rounded to 3 decimals (never the position), plus one OSRM call on the same points → `traffic_ratio`. No later call of the session reaches the provider (the periodic `live` purpose was removed by the critic pass);
4. respond `{legs_s, seqs, traffic_ratio?}` (*and, as built Wed 23 Dec 2026, `kinds`, `tod_factor` and `dwell_s`: the factor of the hour is a staff setting the phone cannot read, so `get_navigation_stops` gives it and the pickup dwell to the driver*) (*as built, Thu 17 Dec 2026, B38b:* `legs_s[i]` is the drive time in seconds from the stop before it, the position for the first, to the stop `seqs[i]`, `null` being the campus, so the device never has to guess which legs the server kept; from a campus the final destination has a seq of its own and is routed only if the device sends it; `traffic_ratio` stays out until B64; OSRM down or without a route answers `route_unavailable` (503), and a second call for one session within 5 s of one that passed the driver and session check, even if nothing was then routed, is `rate_limited`). Nothing is stored and the body is never logged; the position goes only to our own OSRM.

The device then picks the live factor: the `traffic_ratio` of the T−15 call (§3.6.3) during the first 10 min after it; else the **observed pace** once the car has moved for ≥ 5 min (time since leaving the start zone ÷ free-flow duration covered, smoothed with α = 0.3, clamped 0.8–3.0); else `tod_factor(now)`. `ETA_i = now + Σ legs × factor + dwell for the pickups still ahead` (from a campus, for the drop-offs still ahead, as §3.4 plans them). It goes into the broadcasts, one entry per remaining stop in `eta.stops` (§5.4; `eta.src` says which factor), and onto the driver's screen. (*As built Wed 23 Dec 2026, B38b:* the time stood at a stop, the next one within 60 s of road and the road left unchanged, is left out of the pace, or a driver waiting for the promised time would read as traffic.) If `eta-live` fails, the device counts the last legs down with elapsed time and marks `src: 'model'`.

#### 5.6.1 The passenger's pickup range and status line (added Thu 8 Oct 2026, S0-58)
- **Where:** the passenger's **to-campus** TripCard (07 §5.5; search results M23, Home's next ride M11), the trip page M26 and the M36 peek line (05 owns the screens). From-campus cards ("Leaves CST 17:30") and the driver's own cards keep the departure time and show no range.
- **Computation** (`pickupRange` in `app/src/trip/pickup-range.ts`, pure and unit-tested): `centre = max(pickup ETA, promised_at)`, rounded to the nearest whole minute (30 s rounds up); the range is `centre − 2 min` to `centre + 2 min`, so it never starts more than 2 min before the promised pickup (03 DL-2 never moves a pickup earlier, and the no-show windows run from `promised_at`). The pickup ETA is `planned_eta_at` (§3.4) before **Start trip** and the passenger's entry in the broadcast's `eta.stops` after it; in search results, before any booking, it is `stop_eta_at` (§2.5) and there is no `promised_at`. Once the driver has started, the range moves live wherever it shows (the screen reads the trip's `live:` topic, §5.5).
- **Shown as** "07:39 – 07:43 pickup" on the left and "by 07:55" on the right (layout L1 "Two ends": no arrow, no driver start time; the campus is in the list's title or the sheet header). "by" is always the driver's fixed promise `latest_arrival_at`, never a live estimate. A screen reader says "between 07:39 and 07:43" for the range and "about 07:41" for a single estimate. No "≈" anywhere in the app. *Amended Fri 9 Oct 2026 (S0-63):* the range is written with an en dash and a thin space on each side and never breaks across two lines, as 07 §8 writes every time range; it was "07:39–07:43 pickup". The spoken form is unchanged. *Amended Sat 10 Oct 2026 (S0-64):* on the TripCard (M23, M11) the right end no longer reads "by 07:55": the time stands under a small "Arrives by" label, right-aligned above it (07 §5.5 has the type and the layout), and a screen reader reads that end as one phrase, "arrives by 07:55". The number is unchanged: the driver's promise `latest_arrival_at`. The M26 and M36 peek line keeps "07:39 – 07:43 pickup · by 07:55" (drawn with the map sheet). *Amended Sat 10 Oct 2026 (S0-65):* on the TripCard (M23, M11) the left end no longer reads "07:39 – 07:43 pickup" either: the word "pickup" becomes a small "Pickup" label above the range, in the same caption role and grey as "Arrives by", so the card's first line is two rows: the labels "Pickup" at the start and "Arrives by" at the end on one line, and under them the range and the promise's time on one baseline (07 §5.5 has the type and the layout). The range, the number and the M26 and M36 peek line are unchanged; the card's exact spoken sentence stays open (07 §5.5). *Amended Sat 10 Oct 2026 (S0-66):* the peek of the passenger's to-campus trip (M26, and M36 before pickup) now opens with the card's first line as well: the labels "Pickup" and "Arrives by" over the range and the promise's time on one baseline (07 §5.5, 05 §4.9); the S0-64 and S0-65 notes above, that the M26 and M36 peek line keeps "07:39 – 07:43 pickup · by 07:55", are amended. Not decided, to be drawn with their screens: the driver's peek line ("Leaves 07:25 · at CST by 07:55"), the from-campus line ("Leaves CST 17:30") and M36 after pickup (S0-58: only "by 07:55" stays); where M26's date and campus go now that the map screens have no top bar is open too.
- **Status line:** none while planned and before trip day; from T−60 (trip day opens) "Ride hasn't started yet" until the driver taps Start trip; then "On the way · live" with a small red live dot (also while the start-zone mask hides the car, §5.4); "Running late · at CST about 08:01" once the live campus estimate (`eta.campus_s`) passes the promise, the only place the live campus estimate shows; "Live location not shared for this trip" and "Last position 3 min ago" as in §5.1 and §5.7; "Sharing ended (time limit)" at the cap (§5.2). Colours, icons and copy are 07's and 05's.
- **Golden cases** (unit, `pickup-range.test.ts`): pickup ETA 07:40:20, promise 07:41:00 → "07:39 – 07:43"; ETA 07:44:40, promise 07:41:00 → "07:43 – 07:47"; ETA 07:41:30, no promise (search) → "07:40 – 07:44" (half a minute rounds up). Amended Fri 9 Oct 2026 (S0-63): the strings carry a thin space on each side of the en dash (they were "07:39–07:43", "07:43–07:47" and "07:40–07:44"); whether they also carry a word joiner after each thin space, to keep the range on one line, is open (07's design step D4 or the build step).

### 5.7 Stop rules and failure states
- Sharing stops (research 09 §3.4; amended Thu 8 Oct 2026, S0-58: there is no Stop or Pause button) only when: **to-campus:** the campus arrival is detected (§6.1) or the driver taps « Arrived », since every passenger gets off there; **from-campus:** the last drop-off is confirmed (§6.1); the trip is cancelled or interrupted, or completes (the status broadcast makes the task call `stopLocationUpdatesAsync`); or the cap `expires_at` = least(promised or planned arrival + 30 min, start + 2 h) passes, and passengers see "Sharing ended (time limit)". Swiping the app away (`killServiceOnDestroy`) or a force-quit on iOS also stops the task; that is a failure state like a lost signal, not a stop rule: passengers see "Last position … ago", and there is no penalty.
- Passenger view (amended S0-58): no message for 45 s (`live.stale_after_s`) → the status reads "Last position 45 s ago" and counts up ("Last position 3 min ago"; the car's grey look is §4.2's); the end status → "Sharing ended", or "Sharing ended (time limit)" for `cap`. The 120 s "Sharing paused" state is retired with `live.paused_after_s` (§9): with no pause in the product, the words would mislead.
- OEM battery managers (Huawei, Xiaomi, OnePlus rank worst [V, research 09 §1.2]): a help page linking dontkillmyapp.com; never request `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, which Play restricts [V].
- Token expiry during a share: the task refreshes and calls `realtime.setAuth`; tested with a 5-minute JWT.
- Store paperwork for USJ's first upload (research 09 §2): Play foreground-service declaration "User-initiated location sharing" with a video; Data safety "Precise location: collected, ephemeral, app functionality, required for drivers during a trip they drive" (S0-58; was "optional"); the Apple 2.5.4 review note. Since S0-58 these drafts belong to the core gate G-C (B48), and the iOS location review is a core risk.

### 5.8 Disclosure sheet (publish form; it is also Play's prominent disclosure and the Law 81 consent)
> **Share your live location when you drive**
> Your accepted passengers will see your car on the map from when you tap "Start trip" (at the earliest 15 minutes before departure) until the trip ends (you arrive at {campus short name}, for example CST Mar Roukoz, or your last passenger gets off), for 2 hours at most. Sharing is required to offer rides: it cannot be paused during a trip, and if you withdraw it in the privacy centre you can no longer publish trips. During the trip the app keeps using your location in the background and with the screen off. Your phone also uses it, on the phone only, to detect your arrival at the campus; only the "arrived" event and its time are sent, never your position. Your location is not saved: it is sent live and never stored, and it is never sent to any other company.
> ☐ **I agree to share my live location on the trips I drive** (required to offer rides)

Which wording is the recorded consent text (this sheet, 05 M38 or 08 §20.8, `live_location@v2` since S0-58) is OQ4-15; the default is 08's. (Amended Thu 8 Oct 2026, S0-58: "You can stop sharing at any time" removed, the condition of driving and the end of the trip in both directions added; the checkbox note was "required for trips to a campus"; the per-trip title and checkbox made standing.)

Passenger notice, shown once and added to the charter: "The driver's position is shown to you only for this trip. Don't record or share it." [research 09 §3.6].

### 5.9 Acceptance checks (live location)
- **G-Live** (PLAN LIV-1): an accepted persona receives positions from the emulator driver; a non-accepted persona receives none; no coordinate in any table or log (a grep of the database dump and of the Postgres, API, Caddy and OSRM logs for the seed coordinates' first four decimals); sharing stops at the campus arrival, at the driver's « Arrived » tap, at the last drop-off and at `expires_at` ("Sharing ended (time limit)"). Since S0-58 this is part of the core gate G-C (B48), with the Maestro core flow `day-03` (was `e2-01`) on Android and an iOS simulator video.
- **Fixes while stopped** (Android, `distanceInterval: 0`): a 90 s stop in the emulator route yields at least 8 fixes.
- `start_live_session`: refused at T−16 min, accepted at T−15; refused without consent; `publish_trip` without consent raises `live_consent_required` in both directions, and no screen offers a Stop or Pause control during a trip (S0-58); after a roster change the topic rotates and the cancelled passenger receives nothing within 5 s.
- **Start-zone mask:** no `lat`/`lng` in any broadcast while the car is within 250 m of its start point, while the passengers' status already reads "On the way · live" (S0-58).
- **Payload `v: 2`** (S0-58): every broadcast's `eta.stops` lists each remaining passenger stop in route order (at most 4), so a passenger whose pickup is not next receives their own ETA; the pickup range passes §5.6.1's golden cases.
- **iOS:** a simulator clip with the app in the background and the location indicator visible (branch B of EX-11).
- **Token refresh:** with a 5-minute JWT, sharing survives three refreshes.

---

## 6. Arrival detection and late arrival (core since Thu 8 Oct 2026, S0-58; was extra 2)
The student chose "Core: detected live" (S0-58): the detector, the `geofence` source, the late bands, the marks, `late_arrival.marked` and the driver's 24 h contest ship in core step A-1 (BUILD-STEPS B38c, after B38a), under the same `features.live_location` switch (no separate flag); the refunds (50 % over 5 min, full over 15) stay with the wallet extra X6. There is no late-start penalty: as long as the promised arrival is not passed, the driver is fine.

### 6.1 The on-device detector (inside the live task; research 12 §1.3, §5.4)
- **Targets:** to-campus, the campus (one target for the whole trip); from-campus, each passenger's drop-off (a 150 m circle), in route order. Pickups are also watched (150 m, 30 s) to mark them "passed" for Navigate (§4.4.2).
- **Campus geofence (every campus):** `campuses.geofence geography(Polygon)` (new column), the trip's own campus only (the detector never watches another campus, so the three Rue de Damas campuses about 300 m apart cannot confuse it): the campus outline taken from OSM, buffered by `arrival.campus_buffer_m` (50 m), simplified to ≤ 64 vertices and sent in the `start_live_session` payload. Where OSM has no campus outline, a circle of `arrival.campus_fallback_radius_m` (300 m) around `campuses.location` [research 12 §1.3]. From the campus list of 2 Oct 2026 (`ui-design/docs/design/campuses.md` Q9): an OSM outline exists for CST (way 286252334 [V, research 04 §2.3]), CSM, CSH, CIS and CLS; CZB has only a **building** outline, which is treated as no outline (a building is not the campus grounds, so the circle is used) [I]; CFDSS, CLN and CZB-TAA have none (circle). `geofence` is nullable in 02 §6.2.1 (null = this 300 m circle; applied by 02 on 2 Oct 2026, N14), and 02 §14.1 seeds it null for CFDSS, CLN, CZB and CZB-TAA. Official gates and car parks: open question OQ4-5.
- **Why not the OS geofence APIs:** Android geofencing needs `ACCESS_BACKGROUND_LOCATION` for apps targeting API 29+ and alerts "usually" within 2 minutes; iOS geofencing needs "Always" [V, research 12 §1.3].
- **Rules, applied on each fix:**
  - `inside` = accuracy ≤ `arrival.accuracy_max_m` (50 m) **and** point-in-polygon (ray casting on the buffered polygon) or distance ≤ the circle radius;
  - a fix with accuracy > 50 m neither starts nor breaks a streak; an accurate fix outside resets it;
  - `entry_ts` = the time of the first inside fix of the current streak;
  - **confirmed** when either (a) **dwell:** the streak has lasted ≥ `arrival.dwell_s` (60 s) with net movement ≤ `arrival.dwell_drift_m` (40 m) since the dwell anchor and, when the platform gives a valid speed, ≤ 1.4 m/s (iOS reports a negative speed when invalid [V, research 12 §1.3]); or (b) **transit:** ≥ `arrival.confirm_fixes` (3) inside fixes spanning ≥ 30 s (the car keeps driving inside the campus to a car park).
- **On confirmation:** queue `report_arrival` with `source = 'geofence'`, `client_ts` = now (the confirmation), `evidence.dwell_s` = seconds since `entry_ts` rounded down to 10 s, and the other buckets (§6.2); stop sharing (§5.7). On the first inside fix, a local notification "Arrived at {campus short name}? Tap to confirm"; a tap there is a `driver_tap`.
- **Anti-spoofing signals (flag, never block):** Android `mocked` (from `isMock`) → `mocked_seen`; two accurate fixes implying > 55 m/s → `teleport_seen`. iOS exposes nothing usable [V, research 12 §3.2]. Maestro's `setLocation` and `travel` produce mocked fixes on Android [V, research 12 §0.5], which exercises this path in CI.
- **False positives** (a 60 s queue at a gate) are harmless: the car is already at the campus edge [research 12 §1.3].
- The detector is a pure function over a fix stream (`app/src/live/arrival-detector.ts`); nothing it holds is persisted, and the event it emits has no coordinates (a unit test asserts it).

### 6.2 Events (`arrival_events`, section 02 / 03 §3.9)
- `arrival_events` rows are **per booking** (section 03: `unique (booking_id, client_event_id)`); a trip-level signal (the campus geofence, the driver's « Arrived ») writes one row per booking still on board.
- Kinds this section produces (section 02 `arrival_events.kind`, a text CHECK list that already includes `departed`): `arrived` (source `geofence` or `driver_tap`), `passenger_confirmed` (the passenger's "I've arrived", source `passenger_tap`), `auto_closed` (`cron`), plus **`departed`**: the device reports leaving its start zone (§5.4), no coordinates, used only by the ETA calibration (§3.4).
- **Evidence** (the whitelist CHECK of sections 02 and 03, from research 12 §4.2): `dist_bucket` ∈ `le150` (inside the campus geofence, or within 150 m of a drop-off), `le500`, `le2000`, `gt2000`, `unknown`; `acc_bucket` ∈ `le20`, `le50`, `le100`, `gt100`, `unknown`; `dwell_s` (0–600, multiples of 10); `mocked_seen`, `teleport_seen`, `live_share` (booleans); `app_version` (semver).
- **What the geofence event carries:** `p_client_ts` = the confirmation time; `evidence.dwell_s` = the seconds from the first inside fix to the confirmation, **rounded down** to 10 s (at most 9 s later than the true entry, never earlier). Section 03 §3.10 then takes `A = effective_ts − dwell_s`, the moment the car entered the campus zone.
- **`report_arrival`** (section 03 §4.7) with `p_source = 'geofence'` or `'driver_tap'`; its server flags (`arrival_flag`): refused before `departure_at`; `too_early` when `effective_ts < departure_at + max(300 s, 0.5 × the booking's leg duration)`; `far` when `dist_bucket ∈ (le2000, gt2000)`; `mocked`; `teleport`; `offline_late` (information only) when `received_at − client_ts > 30 min`. `effective_ts = least(coalesce(client_ts, received_at), received_at)` (03 §1.5).

### 6.3 Late-arrival computation (to-campus only; section 03 §3.10 is binding)
| Priority | Evidence | `A` (the arrival instant) |
|---|---|---|
| 1 | a clean `geofence` `arrived` event at the campus (no `too_early`, `far`, `mocked` or `teleport` flag) | `effective_ts − evidence.dwell_s` (the entry time) |
| 2 | otherwise the driver's trip-level « Arrived » tap (a flagged geofence event falls to this level) *(as built Tue 22 Dec 2026, B38c: the driver's last « Dropped off » list that arrives the trip counts too, at its `effective_ts`, unless its events carry the `far`, `mocked` or `teleport` flag; 03 §3.10)* | `effective_ts` of the earliest such tap |
| 3 | otherwise (passenger confirmations only, or an auto-close) | none: `late_status = 'not_measured'` (DL-12: the passenger's tap never measures lateness) |

- A higher-priority event received within `late.reevaluate_window` (15 min) after the first campus arrival event replaces `A`; after that `A` is final (03). A recorded lateness only rises: the replacement never lowers it, nor voids or shrinks the mark.
- `late_by_s = A − latest_arrival_at` (whole seconds).
- **Bands** (`late.grace_s` 300, `late.full_refund_after_s` 900; APP-CONCEPT "up to 5 min: nothing; more than 5 min: 50 % back and a mark; more than 15 min: full refund"):

| `late_by_s` | `late_status` | Effect |
|---|---|---|
| ≤ 300 (early, on time, or up to exactly 5:00 late) | `on_time` | nothing |
| 301 … 900 | `half` | each on-board passenger gets 50 % of `price_final` back (X6); one late-arrival reliability event for the driver, pending a 24 h contest |
| > 900 | `full` | full refund; the same single reliability event |

- **Contests** (section 03 §3.12): the driver opens `open_contest(subject = 'late_arrival')` within 24 h (02 `disputes.reason_code`: `accident_or_emergency`, `road_closure`, `police_check`, `other` + a note); one trip-level dispute covers every affected booking. From X6, a passenger who thinks a `not_measured` or `on_time` result is wrong opens `open_contest(subject = 'payment', reason = 'late_not_measured')` before the hold settles (03 §3.10; `arrival` is not a `dispute_subject`, critic pass); before X6 no money moves, so there is nothing to contest and the passenger can report the trip. A moderator decides with the timeline: every event with its source, buckets and flags, the planned and actual times, never a coordinate (none exists).
- A stop the driver accepted despite `breaks_promise` changes nothing: "the late penalty still applies" (APP-CONCEPT).
- Columns (section 03 Appendix A): `trips.arrived_at`, `arrival_source`, `late_status`, `late_by_s`.

### 6.4 When location is off or interrupted
| Situation | What happens |
|---|---|
| The driver never started sharing | no geofence; the driver's "Arrived" tap is the evidence; reminder at planned arrival + 30 min (03); auto-close at + 2 h → `not_measured` |
| Sharing stopped mid-trip (battery, app killed) | passengers see "Last position … ago" (§5.7; was "Sharing paused" until S0-58); on next open the driver's app shows a sticky "Trip in progress — tap Arrived when you arrive"; the tap is the evidence. *As built Fri 18 Dec 2026, B38a client part 7: in a started trip with nothing shared, M36 also shows a tappable strip, « You're not sharing your position — Tap to share it with your passengers »; only that tap shares again (the consent asked first if it is due, §5.1), and the reason sharing last stopped by itself stays on the screen until the driver's next tap, even after they left it* |
| OS permission revoked mid-trip | as "never started" from that moment |
| No fix with accuracy ≤ 50 m inside the campus | no geofence event; the local prompt still appears at the first inside fix with accuracy ≤ 100 m, and its tap is a `driver_tap` |
| Network lost at arrival | the event waits in a small durable queue on the device (kind, trip, `client_event_id`, `client_ts`, buckets; **no coordinates**) and is replayed; the contest window starts at `received_at` |
| Mock location detected (Android) | the geofence event is flagged `mocked`, so it is not clean evidence; the driver's tap decides; a contest goes to a moderator |

### 6.5 Links to other sections
- Holds and releases (X6) follow section 03 DL-4; the late bands feed section 03 §2's late-arrival share.
- Ratings unlock at arrival (03). Sharing stops on the confirmed campus arrival (§5.7). The calibration uses `departed` and clean geofence arrivals (§3.4).

### 6.6 Acceptance checks (arrival and lateness)
- **Detector (unit, synthetic fix streams):** the entry time survives a 60 s dwell; a 45 s gate queue followed by leaving gives no event; 3 moving fixes over 32 s inside give an event; 80 m fixes are ignored; `mocked` propagates; a 60 m/s jump sets `teleport_seen`; the emitted event has no numeric key except `dwell_s`; a campus without an outline (CLN, for example) is detected with the 300 m circle around its `location`; a stream that passes through CSM's outline on the way to CIS gives no event for a CIS trip until it enters CIS's outline.
- **pgTAP** (with section 03's T-LATE-1..4): bands at 300 / 301 / 900 / 901 s; `A = effective_ts − dwell_s` for a geofence event (a transit confirmation 40 s after entry, sent at 07:59:40 with `dwell_s = 40`, gives `A` = 07:59:00); a clean geofence beats a driver tap; a flagged geofence falls back to the tap; passenger confirmations alone give `not_measured`; `too_early` at departure + 599 s on a booking leg of 1,200 s (threshold 600 s) but not at + 600 s; refused before departure; evidence with a `lat` key or a coordinate-shaped value rejected (`23514`); one reliability event per trip; the mark final only after 24 h (`p_now` parameter).
- **Maestro ARR-4:** an emulator route Kaslik → CST with a slow last segment produces one geofence event with bucket `le150`; the mocked variant is flagged. Since S0-58 the core flows `day-04` and `day-05` (were `e2-02` and `e2-03`) and PT-ARR-01…03 run in the core gate G-C (B48).

---

## 7. The pricing engine (extra 3)

### 7.1 The formula (APP-CONCEPT §2 "Price", "Energy cost", "Legal ceiling")
| Symbol | Meaning | Source |
|---|---|---|
| `D` | `trips.base_distance_m / 1000`: OSRM km home ↔ the trip's campus **without** passenger stops (any campus; the formula does not change with the campus). Detours are never billed (PLAN PX3), and the price stays known from publication | the `publish` route quote |
| `L` | real-world L/100 km of the trip's vehicle (petrol, hybrid, or a plug-in hybrid in charge-sustaining mode) | `vehicle_models` (§7.6) |
| `K` | real-world kWh/100 km (battery EV) | `vehicle_models` |
| `k` | `pricing_settings.peak_factor` (1.14) if `trips.peak_applied` and the powertrain is not `bev`; else 1.00 | `pricing_settings` |
| `P_f` | the approved price of the vehicle's grade in LBP per litre = LBP per 20 L ÷ 20 (95 octane for every car, PLAN PX6) | `fuel_prices` |
| `P_e` | electricity price, LBP per kWh (tier `urban_below_700m` by default) | `electricity_prices` |
| `R` | LBP per US$ | `fx_rates` |
| `n` | paid seats counted: `confirmed` + `boarded` bookings including the one being priced; at settlement `n_final` (section 03 §2) | `bookings` |
| `w` | driver weight, 0.5 | `pricing_settings.driver_weight` |
| `m` | minimum per paid seat, 100 (US$1.00) | `pricing_settings.min_seat_minor` |
| `s` | rounding step, 5 (US$0.05) | `pricing_settings.rounding_step_minor` |
| `c` | full-cost coefficient, US$0.4616 per km (§7.3) | `pricing_settings.full_cost_usd_per_km` |

**Energy cost of the trip** (integer LBP, rounded down):
- petrol, `hev`, `phev`: `E = floor(D × L / 100 × k × P_f)`;
- `bev`: `E = floor(D × K / 100 × P_e)` (APP-CONCEPT gives EVs no rush-hour factor).

**One seat's price** (US cents):
```
raw      = E × 100 / R / (n + w)                         -- exact numeric
seat     = max(m, floor(raw / s) × s)                    -- minimum US$1.00 per paid seat, rounded down to US$0.05
ceiling  = floor(D × c × 100)                            -- the whole trip may never collect more (hidden cap)
if n × seat > ceiling then seat = floor(ceiling / n / s) × s   -- the legal ceiling wins over the minimum
driver override:  free → 0 ;  lowered → min(seat, trips.price_cap_minor)
```
Decisions embedded in it:
- **The legal ceiling beats the US$1.00 minimum** (a law over a product rule). It binds only on very short trips (with 4 passengers at the floor, below 8.7 km) or if fuel ever cost more per km than `c` [computed]. **The formula and the caps are the same for every campus**; distance alone makes a regional trip dearer. On a long trip the ceiling does not bind: at today's prices it would need a car burning more than about 28.7 L/100 km at peak with 4 passengers (38 with one) [computed, 2 Oct 2026].
- **Rounded down**, so a charge never exceeds the exact share (research 08 §5.1).
- **Monotone for the driver:** with the ceiling not binding, the driver's total never falls when a passenger joins (checked for every energy cost from 10,000 to 838,000 LBP at 20.3 km, 1–4 passengers: 0 cases) [V, computed; agrees with PLAN F34]. When the ceiling binds, the total can fall by at most US$0.15 [computed]; accepted, since that only happens on trips worth about a dollar. Campus update (2 Oct 2026): trips to the regional campuses are longer (a Beirut home to CLN or CLS can be 45–85 km [I, synthetic in G11–G14]), so the check was rerun for every energy cost from 10,000 to **4,000,000 LBP** (100 km at more than 24 L/100 km at peak), 1–4 passengers: **0 cases** [V, computed 2 Oct 2026].
- **The driver's lowered price** (`price_mode = 'lowered'`, `price_cap_minor`) is any value from US$1.00 up to the automatic price in US$0.05 steps, or `free`; never higher (the `min`). If the ceiling has pushed the automatic price below US$1.00, the only choices are automatic or free. (Section 03 validates `100 ≤ price_cap_minor ≤ seat_price(1)`, settled by the integration pass, §11 N5.)
- **`peak_applied`** is frozen at publish or at an edit of the time or home pin: true if the base interval `[departure_at, departure_at + base_duration_s × tod_factor]` overlaps a `pricing_settings.peak_windows` window (default Mon–Fri 06:30–09:30 and 15:30–19:00, Asia/Beirut [research 11 §2.3]) on a day that is not a `holidays` holiday, **and** the home-side pin lies inside `pricing_settings.peak_region` (default: the polygon lng 35.44–35.75, lat 33.75–34.07, covering Beirut, the Metn and coastal Kesrouan [I]; pins may be up to 100 km from the campus, 03 `trip.pin_distance_km`, so the region matters). Since every campus is a destination, a trip whose home-side pin is outside this region (most trips to CLN, CLS, CZB and CZB-TAA) never gets the peak factor, and a Beirut home pin driving to a regional campus at peak gets it on the whole base distance, although most of the drive is open highway; the rule is unchanged for v1 (OQ4-8).

### 7.2 Why these factors
| Factor | Value | Evidence |
|---|---|---|
| EPA label → real world | × 1.00 | since MY 2008 the label includes high-speed, air-conditioning and cold tests; pre-2008 rows are re-rated [V, research 11 §2.3] |
| WLTP (ADEME) → real world | × 1.20 | EU on-board meter data: petrol real-world +20.4 % (km-weighted) above WLTP [V, EC COM(2024) 122, research 11 §2.3] |
| NEDC → real world | × 1.40 | the gap "had grown to around 40 %" by 2017 [V, same report] |
| Urban peak `k` | × 1.14 | the median EPA city ÷ combined consumption over 15,394 petrol variants (p25 1.11, p75 1.17) [V computed, research 11]; conservative, since Greater Beirut peak speeds (15–30 km/h, IPTEC 2016) are below the EPA city cycle's 34 km/h [V, research 11 verification #16] |
| Grade | 95 octane for every car | 98 costs about 0.6 % more; most drivers buy 95 [V, research 11 §1.2]; PLAN PX6 |

### 7.3 The legal ceiling: which table, which coefficient
- **Rule** (APP-CONCEPT): a trip can never collect more than the full cost of driving it (fuel, wear, maintenance, depreciation), from a published per-km table, so the app stays cost-sharing and not a fare (Law 243/2012).
- **Table chosen: the French tax administration's barème kilométrique** (BOFiP `BOI-BAREME-000001`, the version in force since 20 Jul 2023 [V]). It is the reference France itself uses for exactly this question: carpool income is not taxable when the price asked "ne dépasse pas les frais engagés", the driver "garde à [sa] charge une quote-part des frais", and the costs cannot exceed "la limite fixée par le barème kilométrique fiscal" [V, service-public.gouv.fr F36495, checked 15 Apr 2026]. The barème stands for the full cost of a car: real expenses (depreciation, maintenance, fuel, repairs, insurance, parking) are capped at "le montant admis en déduction par le barème kilométrique" [V, impots.gouv.fr FAQ].
- **Coefficient:** the smallest class (**3 CV and below**) in the **5,001–20,000 km** band, `d × 0.316 + 1,065 €` [V, BOFiP]. At the Lebanese average of **12,000 km a year** (IPTEC 2016 [V, research 04 §4.1]): `(12,000 × 0.316 + 1,065) / 12,000 = 0.4048 €/km`. At the ECB reference rate of 25 Sep 2026, **1 € = 1.1403 US$** [V, ECB daily XML]: **`c = 0.4616 US$/km`**. The barème has not been revalued for the 2023–2025 income years [V-s, several secondary sites; BOFiP still shows the 2022 table as current].
- **Why the smallest class and the middle band:** it gives the lowest defensible full cost, so the ceiling is the most conservative one (it binds first); any bigger car's real cost is higher, so the ceiling never lets a trip exceed its real cost.
- `c` is admin data with its source text (`pricing_settings.full_cost_source`); an admin updates it yearly (a new barème or exchange rate) with a reason; the change applies only to prices not yet locked.
- The ceiling is **hidden** in the UI (APP-CONCEPT); "How is this calculated?" says "never more than the full cost of the trip".

### 7.4 `private.seat_price`, locking and the dynamic drop
Section 03 §2 is binding for `price_seen_minor`, `price_locked_minor` and `price_final_minor` (DL-7). This section defines the function it calls:

*Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md`):* settlement prices from the rows named on the booking, not from `p_at => trips.arrived_at` (the bullet below).

```sql
create function private.seat_price(p_trip_id uuid, p_passengers int, p_at timestamptz default now())
returns table (amount_minor bigint, currency char(3), fuel_price_id bigint, electricity_price_id bigint,
               fx_rate_id bigint, pricing_settings_id bigint, breakdown jsonb)
language plpgsql stable security definer set search_path = '' as $$ ... $$;   -- owner-only; never granted to clients
```
- **Inputs read at `p_at`:** the trip's vehicle (with its review status and any lower declared figure), `base_distance_m`, `peak_applied`, `price_mode`, `price_cap_minor`; the latest `approved` fuel or electricity row with `effective_on ≤ (p_at at time zone 'Asia/Beirut')::date` and `decided_at ≤ p_at`; the latest approved `fx_rates` row; the `pricing_settings` version in force at `p_at`.
- **Returns 0** when `features.pricing` is off, when the trip is `free`, or when a required input is missing (no approved fuel price yet, no electricity price for an EV): `breakdown.unavailable = 'no_fuel_price' | 'no_electricity_price'`, and the card says "Free (cost share not available)". Carpooling never stops because a price table is missing.
- **Unapproved vehicle** (`pending_review`): `L = least(model value, pricing_settings.review_default_l_per_100km 7.7)` [research 11 §2.7].
- **Settlement determinism:** section 03 freezes `n_final` when the trip reaches `arrived`; this section adds that settlement calls `seat_price(trip, n_final, p_at => trips.arrived_at)` (or `planned_end_at` when no arrival was recorded), so every settlement job computes the same amount whenever it runs.
- **`breakdown`** (for receipts and "How is this calculated?"): `distance_m`, `energy_per_100km`, `energy_unit` (`l` | `kwh`), `consumption_source` and its factor, `peak_factor`, `fuel_grade`, `price_lbp_per_20l` or `price_lbp_per_kwh`, `effective_on`, `decision_no`, `fx_lbp_per_usd`, `energy_cost_lbp`, `passengers`, `driver_weight`, `raw_minor`, `minimum_applied`, `driver_mode`. The ceiling figures are kept in the audit copy only (hidden cap).
- **What re-prices:** a new approved fuel table, exchange rate or settings version changes `seat_price` for everything not yet locked; locked bookings can only go down (`min`). The console's "Freeze prices" switch (`pricing_settings.frozen_fuel_price_id`) pins the fuel row in a crisis.
- *As built Thu 24 Dec 2026 (B70 part 1; decisions log):* the formula is `private.seat_price_for(distance, L, kWh, pending review, peak, price_mode, price_cap_minor, passengers, p_at)` and the rush-hour rule `private.peak_applies(home pin, campus, departure, base duration, p_at)`; both are owner-only and nothing calls them yet. `private.seat_price(trip, passengers)` above, the trip's columns and the wiring wait for the X3 columns, which come with part 2: it will read the trip and its car and hand the figures over. It returns `pricing_settings_version` (02 §6.11.6's key), not `pricing_settings_id`; the breakdown's `consumption_source` and factor come with the car. `unavailable` is also `no_fx_rate`, `no_distance`, `no_pricing_settings` or `no_vehicle` (no consumption figure at all; two figures are `invalid_input`). A `free` trip returns before the car's figure is looked at, and an unknown review state is capped like `pending_review`. With `features.pricing` off nothing is read and the breakdown is empty. The grade is `pricing_settings.fuel_grade_default`. Only an `approved` row is read, except the frozen fuel row (`frozen_fuel_price_id`), which stays in use once a newer table has superseded it; a frozen row that is waiting or refused gives `no_fuel_price`. A `p_at` before a table that has since been superseded also finds no price. **Deferred to part 2:** settlement must price by the booking's row ids, not by `p_at` alone as the settlement bullet above says, since those rows may be superseded by then. G10's 154,862 LBP is the unrounded 235.2146 / 50; the stored 4.7043 gives 154,863 and the same cents. The electricity table has no `effective_on` or `decided_at`: its row is the latest approved one of the tier with `period_month` ≤ the day of `p_at` and `created_at` ≤ `p_at`.

*Amended Sat 26 Dec 2026 (B68):* there is no declared consumption (`x3-pricing-impact.md` §8 Q5); after a trip stops, the car's figures frozen on the trip are read, not the car (its §3.3).

### 7.5 Where prices appear
- **Publish form:** "About US$1.65 per seat with 1 passenger · drops as passengers join · US$1.00 minimum", with **Lower the price** (US$1.00 to automatic, US$0.05 steps) and **Free ride**. The server computes the number from the `publish` quote; the client never sends a price.
- **Search card and request:** "US$1.65 · drops if others join · about 147,000 LBP" (LBP display = `floor(amount × R / 100 / 1,000) × 1,000`). No "≈" sign anywhere in the app (S0-58, amended Thu 8 Oct 2026): approximate figures say "about".
- **Before the wallet (X6):** "Indicative amount: no payment in the app yet".
- **Wording:** always "cost share", never "fare" or "ride price"; the i18n banned-words check (PLAN W4.3) includes `fare`, `tariff`, `ride price`.
- **"How is this calculated?":** the formula in plain words, the car's figure and source, the fuel table's date and decision number, the exchange rate, and the Impact USJ method (§8).

### 7.6 Vehicle energy data (`vehicle_models`, section 02 table 32)
*Amended Tue 15 Dec 2026 (B56, the X1 design pass, `docs/design/review-log.md` X1-5 and X1-14): the builder is `tools/data/build-vehicle-models.ts` (Node TypeScript, as every tool), not the Python script below; it runs on committed extracts until the EPA and ADEME hosts are reachable; the eight categories below are the fallback list of M47.*

**As built (B57, 26 Dec 2026):** `tools/data/build-vehicle-models.ts` writes `supabase/seed/vehicle_models.csv` (loaded into every database by `20261225366900_b57_vehicle_models.sql`, which `tools/data/vehicle-models-sql.ts` writes from it, since Mon 28 Dec 2026; About shows ADEME's source and date, M66b) from `tools/data/sources/`: the ADEME extract of 15 Dec 2026; no EPA extract yet, so no EPA rows and only the Morning alias. ADEME has no model year, so its rows cover 2026 only; its plug-in hybrids have no charge-sustaining figure and are left out; `alias_of` holds the twin's slug; the category rows stay in their migration. Cabriolets are left out. The review triggers below ("such rows go to the review queue", L/100 > 12, large categories) were replaced by S0-139: only a category default is reviewed, so these rows are not.

**Columns this section needs:** `make`, `model`, `model_year_from`, `model_year_to`, `variant` (engine litres, cylinders, transmission), `powertrain` (`ice`, `hev`, `phev`, `bev`), `fuel_grade`, `category`, `consumption_source` (`epa`, `ademe`, `category`), `source_ref` (EPA id or ADEME row), `source_cycle` (`epa_label`, `wltp`, `nedc`, `category`), `source_value` (as published), `real_world_factor`, `l_per_100km`, `kwh_per_100km`, `co2_g_per_km`, `alias_of` (Lebanese name → twin row), `dataset_version`, `licence_note`, `active`.

**Build script** `tools/build_vehicle_models.py` (CPython 3.13, reproducible, output committed as `supabase/seed/vehicle_models.csv`):
- Inputs: EPA `vehicles.csv` (public domain; 50,409 rows, updated 18 Sep 2026 [V, research 11 §2.1]) and the ADEME Car Labelling CSV (Licence Ouverte 2.0 [V]).
- Filter: model year ≥ 2005 (older cars take a category, PLAN PX4); petrol, hybrid, plug-in hybrid, electric; diesel only by admin (private diesel cars are banned [V-s, research 11 §2.2]).
- Conversions:
  - EPA MPG → L/100 km = `235.2146 / comb08`, × 1.00; each variant keeps its **thirstiest** trim (an honest ceiling, not a generous one) [research 11 §5.1];
  - EPA EV `combE` (kWh/100 mi) → kWh/100 km = `combE / 1.609344`, × 1.00;
  - ADEME WLTP "mixte max" × 1.20; ADEME EV WLTP × 1.20 [I: no EU real-world EV study was found; such rows go to the review queue];
  - NEDC × 1.40;
  - CO₂ g/km = L/100 × 23.48 (petrol) or × 26.89 (diesel) [V, EPA 8,887 / 10,180 g per gallon, research 11 §4]; `bev` null.
- **Year-bounded aliases** (research 11 round 2): Sunny → Versa; Patrol Y62 (≤ MY 2024) → Armada 5.6 (MY 2017–2024); Patrol 2025+ → Armada 2025+; Prado J150 (≤ 2023) → 4Runner 4.0; Prado J250 (2024+) → 4Runner 2025+ 2.4 turbo; Land Cruiser 300 (2022+) → Lexus LX 600; Hilux 2.7 → Tacoma 2.7; X-Trail → Rogue; Cerato → Forte; Morning → Picanto (ADEME).
- **Categories** (real-world): `small_city` 7.0, `compact` 7.7, `family_sedan` 8.7, `compact_suv` 9.0, `pickup` 11.8, `large_suv` 13.1, `hybrid` 5.0 L/100 km, `electric` 22.5 kWh/100 km [V computed, research 11 §2.5].
- **Scope:** about 60 Lebanese-relevant models with all their variants, the aliases and the categories (PLAN D69); the full EPA import stays optional.

**Anti-gaming** (research 11 §2.7): no free-text consumption ever; a driver may declare a **lower** figure, never a higher one; review queue when L/100 > 12, when the category is `large_suv` or `pickup`, or when the category contradicts the model typed; until approved the price uses `least(model value, 7.7)`; everything is computed server-side.

**Picker** (with the car details, extra 1, PLAN D89): make (type-ahead) → model → year → engine only where it changes the figure → confirmation card "Kia Picanto 1.2 AT (2021): 6.9 L/100 km real-world estimate · source ADEME (WLTP × 1.20) · 162 g CO₂/km"; "I can't find my model" → a category and the review queue. `public.search_vehicle_models(p_q text, p_year int)` uses `pg_trgm`.

### 7.7 Data pipelines

#### 7.7.1 Fuel prices (`fuel_prices`)
**Columns:** `id`, `grade` (`fuel_grade`), `price_lbp_per_20l bigint` (CHECK 500,000–10,000,000), `effective_on date`, `decision_no`, `source` (`price_source`), `source_url`, `raw_sha256`, `status` (`price_status`), `cross_checks jsonb` (new: `[{source, url, value_lbp_per_20l, fetched_at, agrees}]`), `notes text[]` (the soft-check results), `fetched_at`, `decided_by`, `decided_at`, `reason`. Rows are never updated except by the audited status RPCs (section 02: "status-only").

**Job `fuel-price-fetch`:** pg_cron `0 * * * *` (UTC); the function returns at once outside 07:00–22:00 Asia/Beirut, so no DST arithmetic sits in the schedule.

*Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md`):* the jump bound is 20 % on any grade against its approved row; such a table is held `pending` for an admin, and the admins are alerted.

1. **IPT adapter (primary):** `GET https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices` with an identified User-Agent (`CoUSJ-fuel-bot/1.0 (+contact address)`); parse the "Weekly Fuel Prices" heading date `DD / MM / YYYY` and the `UNL 95`, `UNL 98`, `Diesel` rows (L.L. per 20 L). On 27 Sep 2026 the page showed **25 / 09 / 2026: 2,845,000 · 2,863,000 · 2,771,000** [V, fetched]; `robots.txt` allows `/ipt/` [V, research 11 §1.4]. Despite its name the page follows the Tuesday tables too [V, research 11 round 2].
   - **As built (B69, 26 Dec 2026):** the page as it is was described from one read on the student's PC: a date filter stands between the dated heading and the price table, and a price row has five cells (name, price, arrow, change, arrow) after an empty first row. The reader takes that filter as one calendar, its elements and its texts in their order, empty arrow cells and a signed change, and nothing else (`_shared/fuel-page.ts`; runbooks/jobs.md). The run on the real page then showed the navigation's last arrow written `<<`, taken in that one place, and two more date filters below the prices: a whole calendar table that passes the same test is not read for figures.
2. **Cross-checks:** the Ministry of Energy and Water's AJAX price table (it confirms only when it has a row for the same date; it runs about six weeks late [V, research 11 §1.1]) and, optionally, one text news adapter. Each writes a `cross_checks` entry; the console shows them side by side with links, so the admin's approval is the real cross-check.
3. **Normalise:** integers, `effective_on` in Asia/Beirut, `raw_sha256` of the fetched snapshot; skip when the hash equals the previous one.
4. **Hard checks → `rejected`** (kept and visible): every grade within 500,000–10,000,000; the date not in the future and newer than the last approved; `ron98 ≥ ron95`; diesel within ± 50 % of 95 [research 11 §1.6].
5. **Otherwise `pending`**, with soft-check notes: |Δ| > 5 % against the last approved; diesel more than ± 25 % from 95; a single source; a backfill; no decision number.
6. **Every pending row needs one admin approval** (no auto-apply: two agreeing sources almost never exist while the Ministry lags; PLAN D68). About two approvals a week [V, research 11]. RPCs (admin role, audited): `admin_approve_fuel_price(p_id, p_reason)`, `admin_reject_fuel_price(p_id, p_reason)` (reason required), `admin_enter_fuel_price(p_grade, p_price_lbp_per_20l, p_effective_on, p_source_url, p_decision_no, p_reason)` (manual entry; the source URL is required).
   - **As built (B69, 26 Dec 2026):** `admin_enter_fuel_price` approves at once and supersedes the approved row of that grade and date; it runs the reader's value checks against the other grades' latest approved prices, not the two date rules (decisions B69-1).
   - **As built (B69, 26 Dec 2026):** `admin_approve_fuel_price` runs the same value checks again, against the prices in force at the approval, and refuses with `fuel_price_invalid`.
7. On approval, the grade's previous approved row becomes `superseded`; prices not yet locked follow from that moment.
8. **Staleness:** a console badge when the last approved table is more than 7 days old.
9. **Fixtures:** the real anomalies (« 143,300 » on 15 Dec 2025; 98 below 95 on 2 Jan 2026 [V, research 11 §1.3]) and today's IPT HTML.
10. **Seed:** the approved IPT table of Fri 25 Sep 2026, with its URL.

**Amended (S0-139, Fri 16 Oct 2026):** a fetched fuel price that passes the hard checks applies **automatically** (no admin approval; the student: "trust the most popular and official source"); a failing fetch or value keeps the last price and alerts the admins. Only a model not found (`category_fallback`) sends a vehicle to review.
*As built Thu 24 Dec 2026 (B69 part 3; decisions log):* `svc.ingest_fuel_price` takes one table (95, 98, diesel) and approves or refuses it whole; a refusal never raises, it returns the check (`price_range`, `future_date`, `date_decided`, `not_newer`, `ron98_below_ron95`, `diesel_ratio`), writes `fuel_price.reject` with the values and the page's `raw_sha256` (in groups of 7 split by `:`, so that the audit trail's phone-number rule of 08 §13.4 does not refuse the hex) and alerts each admin once. It also answers `new` (something was written) and `cited` (a price row or a refusal's audit row names this copy of the page), read under its lock. Rejected rows are kept for the last three only: a value outside the CHECK has no row, a date to come would hold the date's one place on the day it becomes valid, and a date already decided has its row, so its correction is an admin entry. IPT is the only page read (08 PR-8), so `cross_checks` stays empty and every row notes `single_source`. Its two callers, the Edge Function `fuel-price-fetch` and its job, are part 2 (built in B69 part 4).

#### 7.7.2 Exchange rate (`fx_rates`)
Admin-set: BDL's official rate, **89,500 LBP per US$**, flat since 28 Mar 2024 (BDL daily XLS [V, research 11 §1.5]); columns `rate_lbp_per_usd`, `effective_on`, `source_url`, `status`, `decided_by`, `reason`. An optional monthly job imports the BDL file and raises a `pending` row only when the rate changes. Never a USD figure from a price aggregator (GlobalPetrolPrices' is not at the BDL rate [V, research 11]).

#### 7.7.3 Electricity (`electricity_prices`)
- Columns: `tier` (`electricity_tier`, new: `urban_below_700m`, `rural_above_700m`), `period_month date`, `price_lbp_per_kwh bigint`, `source_url`, `status`, `decided_by`, `reason`. An admin's entry (with its source URL) is approved on entry; `admin_set_electricity_price` is audited.
- **Default:** the Ministry of Energy and Water's monthly private-generator tariff. **August 2026: 48,241 LBP/kWh** in cities and below 700 m, 53,065 above 700 m (fixed parts 385,000 / 685,000 LBP for 5 A / 10 A), published 31 Aug 2026 [V-s, Annahar]. The Ministry's own table stops at June 2026 (41,973) [V, research 11 §1.1], so the admin enters each month from the announcement.
- EV pricing uses the urban tier: CST, the Beirut campuses and most home pins are below 700 m [I], and the lower tariff protects passengers. The Zahlé campuses (CZB at Hazerta, CZB-TAA) are in the Beqaa and may be above 700 m [U]; the urban tier stays the default there too, because it is the lower tariff (OQ4-4). EDL's 10 ¢ / 27 ¢ tariff is recorded as an alternative, not used by default (Q-PD2, OQ4-4).
- Console badge after 45 days without a new month.

#### 7.7.4 `pricing_settings` (versioned, append-only)
`id`, `version`, `effective_from`, `driver_weight 0.50`, `min_seat_minor 100`, `rounding_step_minor 5`, `peak_factor 1.140`, `peak_windows jsonb`, `peak_region geography(Polygon)`, `rw_factor_epa 1.00`, `rw_factor_wltp 1.20`, `rw_factor_nedc 1.40`, `review_default_l_per_100km 7.7`, `full_cost_usd_per_km 0.4616`, `full_cost_source` ("BOFiP BOI-BAREME-000001, 3 CV, 5,001–20,000 km band at 12,000 km a year = 0.4048 €/km × ECB 1.1403 (25 Sep 2026)"), `fuel_grade_default 'ron95'`, `electricity_tier_default 'urban_below_700m'`, `frozen_fuel_price_id` (null), `counterfactual_l_per_100km 8.0`, `co2_kg_per_l_petrol 2.348`, `co2_kg_per_l_diesel 2.689`, `created_by`, `reason`. Edited in one console form with a mandatory reason (PLAN PRC-3); a new version never touches locked prices.

### 7.8 Golden test values (pgTAP `pricing_golden.sql`)
Common inputs: 95 octane at **2,845,000 LBP / 20 L = 142,250 LBP/L** (25 Sep 2026), `R` = 89,500, `w` = 0.5, `m` = 100, `s` = 5, `c` = 0.4616. Kaslik exit → CST = **20,300 m** (OSRM [V, research 11 §3.4]), so the ceiling there is `floor(20.3 × 0.4616 × 100)` = **937** cents. Amounts in cents for 1 / 2 / 3 / 4 paid seats.

| Case | Vehicle, trip | `E` (LBP) | 1 | 2 | 3 | 4 | Driver's total (1–4) |
|---|---|---|---|---|---|---|---|
| G1 | Kia Picanto 1.2 AT (ADEME WLTP 5.733 × 1.20 = **6.8796**), Kaslik → CST, peak | 226,472 (US$2.5304) | **165** | **100** | **100** | **100** | 165 / 200 / 300 / 400 |
| G2 | Toyota Land Cruiser 5.7 V8, MY 2016–2019 (EPA 15 mpg = **15.6810**), same | 516,210 (US$5.7677) | **380** | **230** | **160** | **125** | 380 / 460 / 480 / 500 |
| G3 | Picanto, same route, off-peak (Saturday) | 198,660 | 145 | 100 | 100 | 100 | |
| G4 | Electric, category default **22.5 kWh/100 km**, 48,241 LBP/kWh, same route (no peak factor) | 220,340 (US$2.4619) | 160 | 100 | 100 | 100 | |
| G5 | Land Cruiser, CST → Mkalles **3,000 m** (synthetic), peak; ceiling = 138 | 76,287 (US$0.8524) | 100 | **65** | **45** | **30** | 100 / 130 / 135 / 120 (ceiling binds from 2 seats; the only allowed fall) |
| G6 | G2 with the driver's price lowered to 200 | 516,210 | 200 | 200 | 160 | 125 | |
| G7 | G1 as a free ride | — | 0 | 0 | 0 | 0 | |
| G8 | G1 after a table of 2,900,000 is approved | 230,851 | 170 | 100 | 100 | 100 | |
| G9 | G1 after a table of 2,700,000 is approved | 214,930 | 160 | 100 | 100 | 100 | |
| G10 | Toyota Corolla Hybrid (EPA 50 mpg = **4.7043**), Kaslik → CST, peak | 154,862 (US$1.7303) | 115 | 100 | 100 | 100 | |
| G11 | (campus update, 2 Oct 2026) Picanto, a **synthetic 85,000 m** home ↔ regional campus trip (a Beirut home to CLN at Ras Maska, say), off-peak; ceiling = 3,923 | 831,829 (US$9.2942) | **615** | **370** | **265** | **205** | 615 / 740 / 795 / 820 (ceiling far away) |
| G12 | Land Cruiser (15.6810), the same 85,000 m, peak (a Beirut home pin inside the peak region, OQ4-8) | 2,161,472 (US$24.1505) | **1,610** | **965** | **690** | **535** | 1,610 / 1,930 / 2,070 / 2,140 |
| G13 | Picanto, a **synthetic 45,000 m** trip (a Beirut home to CLS at Saida, say), off-peak; ceiling = 2,077 | 440,380 (US$4.9204) | 325 | 195 | 140 | 105 | 325 / 390 / 420 / 420 |
| G14 | Electric, category default 22.5 kWh/100 km, 48,241 LBP/kWh, the same 85,000 m | 922,609 (US$10.3085) | 685 | 410 | 290 | 225 | |

G1 and G2 reproduce PLAN PAY-3's golden values (Picanto 1.65 / 1.00 / 1.00, Land Cruiser 3.80 / 2.30 / 1.60) [V, recomputed]. G1 displays as "US$1.65 · about 147,000 LBP". G11–G14 (computed 2 Oct 2026 with the same inputs) check longer trips to the regional campuses: the same formula, the US$1.00 minimum not reached, the ceiling far from binding; G11 displays as "US$6.15 · about 550,000 LBP". Their distances are synthetic until R-1 records real OSRM distances to each campus.

**Locking sequences** (section 03 §2 rules on the G-cases):

| Case | Steps | Expected |
|---|---|---|
| L1 dynamic drop | G1: Maya requests (seen 165), accepted (locked 165); Rami requests (seen 100), accepted (locked 100); Karim joins (seen 100, locked 100) | Maya's current = min(165, seat(3)) = 100; Rami late-cancels (< 2 h): fee = floor_to_5(50 % × min(100, seat(3) = 100)) = **50**; `n_final` = 2 → Maya and Karim each pay min(locked, seat(2) = 100) = **100** |
| L2 the price seen protects | G1: Maya sees 165; a 2,900,000 table is approved before the driver accepts (seat(1) = 170) | locked = min(165, 170) = **165** |
| L3 a fuel drop helps | as L2 with a 2,700,000 table (seat(1) = 160) | locked = **160** |
| L4 a cancellation raises back to (never above) the lock, DL-7 | G2: A accepted alone (locked 380); B joins (locked 230) → A's current 230; B cancels early | A's final = min(380, seat(1) = 380) = **380** |
| L5 lowered after acceptance | G2: A locked 380; the driver lowers to 200 | A's current = **200** |
| L6 made free after acceptance | G2: A locked 380; the driver switches to free | A's current = **0** (a free ride can never become paid for A: min with a lock of 0) |
| L7 an EV without an electricity price | G4 with no approved `electricity_prices` row | 0, `breakdown.unavailable = 'no_electricity_price'` |

### 7.9 Error cases
| Case | Behaviour |
|---|---|
| A lowered price above the automatic one, below US$1.00, or not a multiple of 5 | `invalid_input` (`field: price_cap_minor`, rule `price_increase` or `below_minimum`) |
| A client sends any price | impossible: no client RPC takes a price argument except the driver's `price_cap_minor`, and `create_ride_request`'s optional `p_expected_price_minor` (section 03: a higher server price raises `price_changed`) |
| No approved fuel or electricity price | seat price 0 with `breakdown.unavailable` (§7.4) |
| A paid trip without a vehicle | section 03 `vehicle_required` |
| A fuel row failing a hard check (manual entry) | `fuel_price_invalid` with the failed check in `detail` |
| IPT unreachable or its layout changed | the job logs an error row and the console shows "Fetch failed since …"; the last approved table stays in force; manual entry remains |

*As built Sat 26 Dec 2026 (B70):* the rules are `price_increase`, `below_minimum` and, for a figure outside the rounding step, `step`. A weekly ride with no date made yet is compared with the price of its quoted road at rush hour.

### 7.10 Acceptance checks (pricing)
- pgTAP: G1–G14 and L1–L7; a property test over energy costs from 10,000 to 4,000,000 LBP (the driver's total never falls when the ceiling does not bind); a new settings version never changes a locked amount; the fuel hard checks against the real anomaly fixtures; every admin pricing RPC writes an `audit_log` row and requires the admin role.
- Deno: the IPT parser on the saved HTML fixture and on a mutated layout (it must fail loudly, never parse a wrong number).
- Maestro / clip (PLAN EG-2): a new IPT table arrives as `pending` → an admin approves it → the new price shows on Maya's card; a raised price is refused.

---

## 8. Impact USJ (extra 3, right after pricing)

### 8.1 Definitions (one source of truth: litres, or kWh, avoided)
*Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md`):* `money_saved_p` uses the fuel (or electricity) row and rate in force at arrival, not the booking's row.

Computed once per **completed** booking `p` when its trip settles (no-shows, cancellations and free-form estimates never count):

| Quantity | Formula | Source |
|---|---|---|
| `on_board_km_p` (**km shared**) | Σ `leg_distance_m` between the passenger's stop and the campus (to-campus) or the campus and the drop-off (from-campus), ÷ 1,000 | final `trip_stops` |
| `direct_km_p` | OSRM passenger pin ↔ campus | `bookings.direct_distance_m` (insertion quote) |
| `s_p` | answer to "Without CoUSJ, how would you usually make this trip?" (asked once, optional, editable in the profile; `profile_private.commute_counterfactual`, new): drive alone **1**; someone drops me off **1**; bus, van, taxi or service **0**; walk, bike or wouldn't travel **0**; not answered **0.5** | research 04 §4.2 |
| `L_cf` | the passenger's own active registered car (`ice`, `hev`, `phev`): its L/100 km; a `bev`: no CO₂ claim; no car: `counterfactual_l_per_100km` **8.0** (≈ 188 g/km) | `vehicles`, `pricing_settings`; research 04 §4.1 |
| `k` | the trip's peak factor (1.14 or 1.00) | `trips.peak_applied` |
| `detour_litres_p` | `(route_distance_m − base_distance_m) / 1,000 × L_driver / 100 × k ÷ completed passengers`; for a `bev` driver the detour counts at 8.0 L/100 km (conservative) | final route |
| `litres_avoided_p` | `s_p × direct_km_p × L_cf / 100 × k − detour_litres_p` | |
| `co2_avoided_kg_p` | `max(0, litres_avoided_p) × 2.348` (petrol, EPA [V, research 11 §4]) | |
| `money_saved_p` | `max(0, litres_avoided_p) × P_f / R` (fuel the community did not buy), in cents; for an EV-owning passenger, `s_p × direct_km_p × K / 100 × P_e / R` | the same fuel row as the booking |

- **km shared** (solidarity) is shown separately and is never turned into CO₂ [research 04 §4.4].
- Frozen in **`impact_records`** (new, one row per completed booking): `booking_id`, `trip_id`, `campus_id`, `occurred_on`, `on_board_m`, `direct_m`, `detour_share_m`, `s_p`, `l_cf_per_100km`, `k`, `litres_avoided_ml int`, `co2_avoided_g int`, `money_saved_minor`, `method_version`, `created_at`. Written by `private.job_complete_trips` at TR-8 (section 03: "impact figures frozen"); never recomputed when datasets change, so the dashboard never shifts.
- Views: `impact_totals` (new) by campus and month (and faculty only when a group has ≥ 5 members; faculty is optional and self-entered on the member's own profile since S0-20, so members who gave none count under "not given"; the breakdown is an aggregate and never shows a person's faculty): km shared, kg CO₂, money, trips, passengers, and the share of "not answered" counterfactuals (shown, per research 04 §4.4).

### 8.2 Display
- App (Home, small; 05 M11 places it around the layout-A map): "Together: 12,430 km shared · about 1.9 t CO₂ avoided · about US$1,480 saved (estimates)", plus "Your share: …". Admin stats page: the same by month and campus.
- Rounding: km integer; CO₂ in kg with one decimal (tonnes above 1,000 kg); money in whole US$; always "about" and "estimate" (never the "≈" sign, S0-58); a "How is this calculated?" page with the factors and sources; never "carbon neutral" or "zero emission" [research 04 §4.4].

### 8.3 Golden values (pgTAP `impact_golden.sql`)
| Case | Input | Expected |
|---|---|---|
| I1 | Passenger with her own Picanto (6.8796), answered "drive alone", Kaslik → CST 20.3 km, peak, no detour | 1.5921 L → `litres_avoided_ml` 1592, **3,738 g CO₂**, 226,472 LBP → **253** cents |
| I2 | No registered car, did not answer (`s_p` 0.5) | 0.5 × 20.3 × 8.0/100 × 1.14 = 0.9257 L → **2,173 g**, 131,678 LBP → **147** cents |
| I3 | I1 with a 1.2 km detour by a Picanto driver, one passenger | detour 0.0941 L → 1.4980 L → **3,517 g**, **238** cents |
| I4 | Passenger answered "bus/service" (`s_p` 0) with a 1.2 km detour | `max(0, −0.0941)` → **0 g, 0 cents**, km shared still 20.3 |

Rounding: `litres_avoided_ml = round(litres × 1,000)`; `co2_avoided_g = floor(litres × 2,348)`; `money_saved_minor = floor(litres × P_f × 100 / R)`.

---

## 9. Settings added by this section
Section 03 §1.6 already defines and this section reuses: `match.time_window_min` (30), `match.corridor_radius_m` (3,000), `match.max_detour_s` (1,200), `match.refine_top_n` (10), `trip.pickup_dwell_s` (60), `trip.pin_distance_km`, `trip.publish_horizon`, `request.*`, `invite.*`, `route.quote_ttl`, `late.*`, `contest.window`, `arrival.too_early_floor_s` / `arrival.too_early_leg_factor`, `features.*`.

| Key | Default | Used in |
|---|---|---|
| `match.detour_bucket_s` | 120 | §2.4 |
| `match.max_results` | 20 (section 03) | §2.4 |
| `route.max_snap_m` / `route.min_distance_m` / `route.simplify_tolerance_m` | 500 / 1,000 / 10 | §3.3 |
| `route.osrm_dataset_version` | the PBF date | §3.1 |
| `eta.tod_factors` | the §3.4 table | §3.4 |
| `eta.long_leg_slice_s` | 900 (legs above 3 × 900 s are sliced; campus update, 2 Oct 2026) | §3.4 |
| `pin.nearby_places_radius_m` | 1,500 (campus update, 2 Oct 2026) | §3.3.6 |
| `live.start_offset_s` | 900 | §5.1 |
| `live.cap_after_arrival_s` / `live.cap_max_s` | 1,800 / 7,200 (section 02 §6.10.1: `expires_at = least(latest or planned arrival + 30 min, started_at + 2 h)`) | §5.2 |
| `live.broadcast_min_interval_s` / `live.broadcast_move_m` / `live.heartbeat_s` | 5 / 20 / 30 | §5.4 |
| `live.start_mask_m` | 250 | §5.4 |
| `live.stale_after_s` | 45 (`live.paused_after_s`, 120, retired Thu 8 Oct 2026, S0-58: no paused state) | §5.7 |
| `live.eta_refresh_s` / `live.eta_refresh_move_m` | 60 / 500 | §5.6 |
| `arrival.campus_buffer_m` / `arrival.campus_fallback_radius_m` / `arrival.dropoff_radius_m` | 50 / 300 / 150 | §6.1 |
| `arrival.accuracy_max_m` / `arrival.dwell_s` / `arrival.dwell_drift_m` / `arrival.confirm_fixes` / `arrival.teleport_mps` | 50 / 60 / 40 / 3 / 55 | §6.1 |
| `traffic.provider` | `none` (→ `mapbox` after S-TRF-1) | §3.6 |
| `traffic.monthly_cap` / `traffic.daily_cap_factor` | 9,000 / 1.5 | §3.6.4 |
| `traffic.enabled_purposes` | `["publish","insertion","t_minus_15"]` | §3.6.3 |
| `traffic.ratio_min` / `traffic.ratio_max` | 0.8 / 4.0 | §3.6 |
| `traffic.coord_dp_stops` | 3 | PV-4 (`traffic.live_interval_s` and `traffic.coord_dp_live` removed by the critic pass) |
| `map.tiles_source` / `map.tiles_url` / `map.glyphs_url` / `map.sprite_url` | `self` / our hosted URLs (section 07 §6.5 names) | §4.1 |

---

## 10. Build steps (in order; one PR each; tests first; Claude merges per `CLAUDE.md` step 10)

*Amended since 9 Dec 2026: this heading said "the student merges"; Claude merges every PR itself under `CLAUDE.md` step 10.*

Every step is done only when its tests are green in CI, the regression suite is green, Android and iOS (simulator) are checked on a small and a large screen, the security checks pass, and its docs (technical design, user guide, data inventory) are updated (APP-CONCEPT quality rule).

| # | Phase | Step | Done when |
|---|---|---|---|
| R-1 | P1 | OSRM service, logging off, golden routes, refresh script | §3.9 OSRM targets; T-PV2 green |
| R-2 | P1 | `trip-quote` (`publish`, `edit`, `recompute`, `pin` with nearby places), `route_cache` seeded per campus (place ↔ every active campus in range), the ETA model with long-leg slices and the factors, `promise_impossible`, the fallback and `job_route_retry` | ETA-1…8; quote pgTAP; one seeded route per active campus |
| M-1 | P1 | MapLibre map, hosted style D (`cousj-light`: English labels, the attribution above the sheet), route layers, our markers as symbol layers, the three-height-sheet camera padding, the Home map of §4.5, stop list; spike S-MAP-1 | Maestro trip-screen and Home flows; accessibility labels; §4.4.3 |
| C-1 | Core | `search_trips` + `search-trips` + `trip-quote` `refine` (prefilter, insertion detour, ranking, degraded mode) | §2.10; §2.8 performance evidence |
| C-2 | Core | passenger pins, `search_passenger_requests` + the pin-batch `refine`, invites | §2.10 driver-side cases |
| C-3 | Core | insertion quotes for requests and invites, promise warnings, `p_ack_late_risk` | quote pgTAP; ETA-2 in the UI |
| C-4 | Core | Navigate sheet and URL builders; spike S-NAV-1 | §4.4.3 |
| C-5 | Core | `recompute` after a removed stop, DL-2 kept | pgTAP: `promised_at` never earlier |
| L-1 | Core (B38a, S0-58; was X2) | live sessions, one standing `live_location@v2` consent before the first publish, required for every trip (a condition of offering rides), RLS on `live:` topics, the task, broadcast, start-zone mask, the stop rules (no Stop button, the cap message), passenger live map, `features.live_location` as the privacy kill switch | §5.9 G-Live (core gate G-C) |
| L-2 | Core (B38b, S0-58; was X2) | `eta-live`, observed pace, payload `v: 2` with `eta.stops`, the pickup range and status line of §5.6.1 | live ETA shown with `src`; offline countdown; §5.6.1's golden cases |
| A-1 | Core (B38c, after L-1; S0-58, was X2) | the on-device detector, the geofence evidence (`dwell_s` = seconds since entry), `departed` events, section 03's late-arrival evaluation and contests wired to it (the refunds stay X6) | §6.6 |
| T-1 | X2 | spike S-TRF-1; then the traffic adapter behind `traffic.provider`, the budget guard and the console usage view; the traffic hint wired into the core `eta-live` (after L-2; S0-58: X2 is now the traffic provider only) | §3.9 adapter tests; the cost-table text updated with the spike result |
| V-1 | X1 | `vehicle_models` seed script and picker (the review queue ships with X3, step P-2, because 02 tags `vehicles.review_*` X3; 06 AC-13) | picker Maestro flow; seed reproducible |
| P-1 | X3 | fuel pipeline (IPT, cross-checks, approvals), `fx_rates`, `electricity_prices`, the console pages | §7.10 pipeline checks |
| P-2 | X3 | `private.seat_price`, `peak_applied`, the ceiling, the price UI | G1–G14, L1–L7 |
| I-1 | X3 | `impact_records`, `impact_totals`, the in-app figure and the stats page | I1–I4 |

---

## 11. Alignment notes with sections 02 and 03 (read 27 Sep 2026, both still in progress)

> **Settled by the integration pass (27 Sep 2026):** N1 `scheduled`; N2 02's stop kinds; N3 `trip-quote`; N4 `holidays`; N5 `lowered` with `100 ≤ price_cap_minor ≤ seat_price(1)`; N6 stored quotes are `osrm` or `fallback` only (02 amended); N7 02's `arrival_events.kind` list (it includes `departed`); N8 `kind = 'late_arrival'` + `role = 'driver'`; N9 02's `live_end_reason`; N10 `search_trips` (02), called by `search-trips`; N11 adopted; N12 the ceiling wins; N13 same values. The table below is the record of the discussion.
| # | Topic | Section 02 says | Section 03 says | This file |
|---|---|---|---|---|
| N1 | Searchable trip status | `trip_status` `published` | `scheduled` (plus `lapsed`) | `published` (02 owns enum values); 03 must rename or 02 must add `scheduled` |
| N2 | Stop kinds | `stop_kind` `driver_home`, `passenger`, `campus` | `origin`, `pickup`, `dropoff`, `destination` | 02's values; the direction tells pickup from drop-off |
| N3 | Quote Edge Function | `route-compute` (§1.3 role table) | `trip-quote` (§4.3) | `trip-quote`; the refine mode is extended to two batch forms (one pin × many trips, one trip × many pins, §2.3, §2.6) |
| N4 | Holiday table | `holidays` | `holidays` | "the holiday table"; one name must win |
| N5 | Price override | `price_mode` `auto`, `lowered`, `free` | `auto`, `capped`, `free`, `price_cap_minor`, validation `0 ≤ cap ≤ seat_price(1)` | 02's `lowered` + 03's `price_cap_minor`; **the lower bound must be 100** (US$1.00 minimum per paid seat), or the driver chooses `free` |
| N6 | `route_quotes.provider` | — | `osrm`, `osrm+traffic`, `fallback`; durations "multiplied by the traffic adapter's factor" | stored quotes use only OSRM × the time-of-day factors (`osrm`) or `fallback`; **`osrm+traffic` must not be stored**, because Mapbox forbids storing its results (§3.6.5). The adapter's always-on factor *is* the time-of-day table |
| N7 | Arrival kinds | `arrival_kind` `arrived`, `confirmed`, `auto_closed` | `at_pickup`, `boarded`, `absent_marked`, `driver_no_show_reported`, `arrived`, `passenger_confirmed`, `auto_closed`, `interrupted`, `contest_opened`, `admin_resolved` | 02's values for the three this section writes, plus a new `departed`; 02 needs 03's other values too |
| N8 | Late-arrival mark | `reliability_kind` `late_arrival` (+ `trip_role`) | `driver_late_arrival` | "a late-arrival reliability event" |
| N9 | Live end reasons | `trip_completed` | `trip_arrived` | 02's `trip_completed` for the job; the arrival path ends with `last_dropoff` |
| N10 | Search RPC name | `search_trips` / `get_trip` (DM-6) | `search_trips` | 03's name |
| N11 | `seat_price` | — | `private.seat_price(p_trip_id, p_passengers)` returning `fuel_price_id`, `electricity_price_id`, `pricing_settings_version` | adds `p_at timestamptz default now()` and returns `fx_rate_id`; `bookings` should also store `electricity_price_id` and `fx_rate_id` |
| N12 | Legal ceiling vs the US$1.00 minimum | — | OQ-6: the ceiling wins | agreed (§7.1) |
| N13 | Pin distance, corridor, refine size, dwell | — | 1–100 km, 3,000 m, top 10, 60 s | the same values |

**Added by the campus update (Fri 2 Oct 2026), open for the owners of 02 and 03:**

| # | Topic | Section 02 says | This file asks |
|---|---|---|---|
| N14 | `campuses.geofence` null | `geofence` is NOT NULL | §6.1 needs "no outline" for CFDSS, CLN, CZB-TAA (and CZB, building only). **Preferred: make `geofence` nullable**, null = the device uses the 300 m circle around `location`. Alternative: keep NOT NULL and have the seed store that circle as a polygon (then the 50 m buffer must not be added to it). The owners of 02 and 04 decide. **Applied by 02 on 2 Oct 2026:** `geofence` is nullable (02 §6.2.1), null = the 300 m circle; the seed (02 §14.1) has outlines for CST, CSM, CSH, CIS and CLS and null for CFDSS, CLN, CZB and CZB-TAA; §6.1 now says so |
| N15 | `campuses.location` meaning | "the reference point (main gate)" | none of the 9 seeded points is a gate (campuses.md §1); the note should read "the reference point (not necessarily a gate)"; gates are `places` rows of kind `campus_gate` once USJ names them (OQ4-5). **Applied by 02 on 2 Oct 2026:** 02 §6.2.1 calls `location` "the reference point" and says none of the seeded points is a gate |
| N16 | `campuses` purpose, seed and `places.district` | v1 has one active campus and refuses a second (06 AC-14); the seed has CST active and the rest inactive; `district` CHECK lists Greater Beirut districts only | S0-30 removed the single-campus rule: the seed should hold the 9 rows of campuses.md, all active by default (Q2); the `district` list needs regional values or `Other` stays the catch-all (OQ4-10). **Applied by 02 on 2 Oct 2026:** the one-campus rule is gone; 02 §14.1 seeds the 9 rows, all active; `places.district` adds `Koura`, `Tripoli`, `Saida`, `Zahle` (02 §6.2.2); the places seed is about 50 plus about 3 around each regional campus area (02 §14); OQ4-10 is rewritten on that basis |

---

## Open questions
Only what we cannot decide ourselves; each has the default we build with until an answer arrives.

| # | Question | For | Recommended default |
|---|---|---|---|
| OQ4-1 | Live location is a **condition of offering any ride, to or from a campus** (S0-58, amended Thu 8 Oct 2026; was "a trip to a campus"; consented once before the first publish (standing; asked again after a withdrawal or a new version); withdrawing it blocks future publishes). Does USJ (legal / data protection, Law 81/2018) accept it? (index OQ-EB-12, rewritten to "any ride, as a condition of driving", for the next e-mail to M. El Bitar; OQ-ST-30, OQ-ST-31) | USJ legal via M. El Bitar | **Yes, required, as a condition of driving.** Legal basis: necessary to run the trip the driver offers (08, with a DPIA note for the DPO); the consent is explicit, specific and time-boxed, and riding works without it. If USJ refuses: sharing becomes optional again, the card shows "Live location not shared for this trip", and lateness is measured from the driver's tap only |
| OQ4-2 | May a US processor (Mapbox) receive rounded, anonymous route points, and would USJ add a card for the 100,000-request tier in production? | STI | **Demo: the card-free trial, only if S-TRF-1 passes. Production: `traffic.provider = 'none'` until STI decides**; the free model carries every ETA meanwhile |
| OQ4-3 | Is the French tax barème (smallest class, US$0.4616/km) an acceptable published full-cost table for the Law 243/2012 "cost-sharing, not a fare" ceiling? | USJ legal | **Yes**, stored as admin data with its source; another table can replace it without code changes |
| OQ4-4 | Which electricity price should EV cost shares use: the monthly generator tariff, EDL's tariff, or no paid EV rides (Q-PD2)? | USJ | **The Ministry's monthly generator tariff, urban tier** (48,241 LBP/kWh for August 2026), entered monthly by an admin |
| OQ4-5 | Official perimeter, drop-off gate and car parks **of each campus** for the arrival geofence and the trip's end point (Q-B8; campus update: every campus, `ui-design/docs/design/campuses.md` Q1, Q9) | STI / campus services | **No gate: trips end at the campus reference point (`campuses.location`); the geofence is the OSM outline + 50 m, or a 300 m circle where there is no outline** (CFDSS, CLN, CZB-TAA, and CZB, which has only a building); CLS's mapped OSM gate is a hint only |
| OQ4-6 | Can STI obtain an official fuel-price feed from the Ministry / DGO, or IPT's written agreement to read its page (Q-PD1)? | STI | **Read IPT hourly with an identified bot and attribution; one admin approval per table**; manual entry always possible |
| OQ4-7 | Which CO₂ factor should an electric car use (USJ's sustainability method, Q-C13)? | USJ sustainability office | **No CO₂ claim for an EV counterfactual; an EV driver's detour counts at the petrol default** (both under-claim) |
| OQ4-8 | (campus update, 2 Oct 2026) The peak factor uses only the home-side pin's region (Greater Beirut). Should a trip from Beirut to a regional campus get the 1.14 factor on its whole distance, and should regional towns (Tripoli, Saida, Zahlé) get their own peak regions? | the student, then USJ | **Unchanged for v1:** the home-side pin inside `peak_region` decides; G12 shows the effect; the calibration data of §3.4 will show whether it is fair |
| OQ4-9 | Should the time-of-day factors differ per campus (regional traffic is unlike Greater Beirut)? | the student | **One table for every campus in v1;** the calibration groups by campus, and per-campus factors are added only if its suggestions differ by ≥ 0.10 with n ≥ 20 |
| OQ4-10 | Which common spots (`places`) should each regional campus's area have for the pin hint and the precomputed routes? (Premise rewritten 2 Oct 2026, after 02's update.) 02's seed has about 50 places in Beirut, the Metn and Kesrouan plus about 3 each around Tripoli and Koura (CLN), Saida (CLS) and Zahlé (CZB, CZB-TAA) (02 §14), and `places.district` allows `Beirut`, `Metn`, `Kesrouan`, `Baabda`, `Koura`, `Tripoli`, `Saida`, `Zahle`, `Other` (02 §6.2.2). Are about 3 spots per regional area enough, and which ones? | 02's seed owner, then campus services | **02's seed as written: public corners and landmarks around each regional campus's town from OSM (named highway exits, squares, landmarks), tagged with their own district (`Koura`, `Tripoli`, `Saida`, `Zahle`); `Other` only for a spot outside every listed district;** where an area has fewer spots, the hint shows fewer nearby places |
| OQ4-11 | Should the Rue de Damas campuses (CSM, CSH, CIS, about 300 m apart) share routes or a drop-off? | the student, then USJ (campuses.md Q5) | **Settled Fri 2 Oct 2026 (S0-47, index OQ-ST-14), on this default.** **Three separate campuses everywhere in matching, caches and geofences;** only the Home map clusters their markers when they overlap on screen |
| OQ4-12 | For a new member with no recent pin and no location permission, should Home open on every active campus (the whole country) or on Greater Beirut? | the student | **Every active campus** (§4.5, rule 3): no guess about where the member lives |
| OQ4-13 | (campus update, 2 Oct 2026) Up to which zoom should the Home map cluster campus markers? §4.5 clusters overlapping markers (40 px radius); 07 §6.6 asks that at the Beirut zoom the three Rue de Damas campuses stay distinguishable, and 07 OQ-UI-11 defaults to three markers | the student, with 07's owner | **Cluster only below the zoom of 07 §6.6's Beirut check (`clusterMaxZoom` one level under it); at and above it, three markers whose labels give way first.** The value is set with 07 when the M11 board is drawn. **Settled Fri 2 Oct 2026 (S0-47), with 07 (OQ-UI-11):** campus pins cluster when they crowd, `clusterRadius` 32 and `clusterMaxZoom` 14 (07 §6.4 item 5's values, rendered in map-lab), so at the Beirut Home overview CSM, CSH and CIS are one navy pin with a count and the chip "3 campuses · CSM, CSH, CIS" (`s2-home-beirut`; on the whole-country view the Beirut-area campuses form one "5 campuses" pin, `s2-lebanon`), and from z15 on (the Rue de Damas zooms, `s2-damas` at z15.5) they are always three pins with their own labels; 07 §6.6's Beirut check accepts the cluster pin as "distinguishable" (no pin stacked half-hidden). This replaces this section's 40 px radius and the "three markers at the Beirut zoom" default |
| OQ4-14 | (campus update, 2 Oct 2026) Should the "Where to?" campuses after the recent ones be ordered by straight-line distance from the map's centre instead of by `campuses.sort`? (This section suggested distance before the 2 Oct fix; 02 §6.2.1, 05 M22 and 07 `CampusPicker` use `sort`) | the student | **`campuses.sort`** (02, 05, 07). A distance order, if wanted later, is computed on the device from the public `campuses` rows and never sent to the server |
| OQ4-15 | (campus update, 2 Oct 2026) The live-location disclosure has three wordings: §5.8 here, 05 M38 ("a new text version") and 08 §20.8 (`live.disclosure`, `live_location@v1`). Which is the recorded text? | the student, then USJ legal (OQ4-1) | **08 §20.8's text is the one versioned and recorded in `consents`** (08 owns the consent texts); §5.8's sheet shows that text when the copy is finalised; its campus placeholder stays `{campus short name}`. Since S0-58 (Thu 8 Oct 2026) the version is `live_location@v2` (core, "required to offer rides"), with `privacy@v2` |

## New names proposed
| Kind | Name | Purpose |
|---|---|---|
| Table (private) | `traffic_api_usage` | budget-guard call log; no coordinates, no durations (§3.6.4) |
| Table | `impact_records` | frozen Impact USJ figures per completed booking (§8.1) |
| View (private) | `eta_calibration_suggestions` | observed ÷ predicted duration ratios per factor window (§3.4) |
| View | `impact_totals` | Impact USJ aggregates by campus and month (§8.1) |
| Enum | `route_status` = `ready`, `estimated`, `stale` | §3.2 |
| Enum | `traffic_purpose` = `publish`, `insertion`, `t_minus_15` (no `live`, critic pass) | §3.6 |
| Enum | `electricity_tier` = `urban_below_700m`, `rural_above_700m` | §7.7.3 |
| Enum | `commute_counterfactual` = `drive_alone`, `dropped_off`, `bus_taxi_service`, `walk_other`, `not_answered` | §8.1 |
| Value | `departed` in 02's `arrival_events.kind` list (adopted) | calibration event (§6.2) |
| Columns | `trips.route_status`, `base_distance_m`, `base_duration_s`, `osrm_dataset_version`, `peak_applied`; `bookings.direct_distance_m`, `electricity_price_id`, `fx_rate_id`; `campuses.geofence`; `profile_private.commute_counterfactual`; `fuel_prices.cross_checks`, `notes`; the `pricing_settings` columns of §7.7.4; `route_quotes.base_distance_m`, `base_duration_s`, `direct_distance_m`, `osrm_dataset_version` | §3.2, §3.3, §7, §8 |
| Functions | `public.search_vehicle_models`, `public.get_impact_summary`, `public.admin_approve_fuel_price`, `public.admin_reject_fuel_price`, `public.admin_enter_fuel_price`, `public.admin_set_fx_rate`, `public.admin_set_electricity_price`, `public.admin_publish_pricing_settings`, `private.plan_stop_times`, `private.job_route_retry` (scheduled by 03 §6 as `route-retry`); `private.seat_price` gains `p_at` (N11) | this section |
| Edge Function | `eta-live`; shared modules `_shared/traffic-provider.ts`, `_shared/eta-model.ts` (`trip-quote`, `search-trips` and `fuel-price-fetch` already exist in sections 02 and 03) | §1.3 |
| Settings keys | the §9 keys not already in section 03: `eta.*`, `live.*`, `arrival.*` (except `too_early_*`), `traffic.*`, `map.*`, `match.detour_bucket_s`, `match.max_results`, `route.max_snap_m`, `route.min_distance_m`, `route.simplify_tolerance_m`, `route.osrm_dataset_version` | §9 |
| Spikes | S-TRF-1 (Mapbox Lebanese coverage), S-MAP-1 (`pmtiles://` in the RN wrapper), S-NAV-1 (waypoints and app detection on devices) | §3.6.6, §4.1, §4.4 |
| Files | `tools/build_vehicle_models.py`, `infra/osrm/refresh.sh`, `app/src/trip/navigate.ts`, `app/src/live/arrival-detector.ts`, `fixtures/eta-golden.json` (`packages/test-fixtures/golden/eta.json` as built, B15) | §7.6, §3.1, §4.4, §6.1, §3.4 |
| Settings keys (campus update, 2 Oct 2026) | `eta.long_leg_slice_s` (900), `pin.nearby_places_radius_m` (1,500) | §3.4, §3.3.6 |
| Payload, function and file (live location in the core, Thu 8 Oct 2026, S0-58) | live payload `v: 2` with `eta.stops`; `pickupRange` in `app/src/trip/pickup-range.ts` and its `pickup-range.test.ts`; retired: the from-campus sharing toggle, the Stop sharing control and `live.paused_after_s` | §5.4, §5.6.1, §5.1, §5.7, §9 |
| Function and copy (added Wed 7 Oct 2026, ADD-TECH) | `geoIntentUrl` in `app/src/trip/navigate.ts`; the Navigate sheet's Android row "Other app: next stop" (05 M37's copy) | the standard `geo:` intent for any installed map app (§4.4) |
| Map layer ids (campus update) | ~~`cousj-campus-clusters`~~ on the Home map: **renamed Fri 2 Oct 2026 (S0-47) to 07 §6.4's `cousj-campus-cluster`**, with the campus layers `cousj-campus-labels`, `cousj-campus-pins` and `cousj-campus-block` (07's; this section's `cousj-campus-marker` now names them together). Renamed 2 Oct 2026 from this section's earlier `campuses` and `campus-clusters`; the §4.2 ids `route-casing`, `route-line`, `stops`, `stop-labels`, `driver`, `me` are retired for 07 §6.4's `cousj-*` ids | §4.2, §4.5 |

## Sources (read on 27 Sep 2026 unless marked)
**Traffic providers**
- Google Maps Platform pricing: https://developers.google.com/maps/billing-and-pricing/pricing · Routes API usage and billing (SKU triggers, billing required): https://developers.google.com/maps/documentation/routes/usage-and-billing · Google Maps Platform Terms of Service, §3.2.3 (last modified 26 Aug 2026): https://cloud.google.com/maps-platform/terms
- TomTom pricing: https://docs.tomtom.com/pricing · Routing API market coverage: https://developer.tomtom.com/routing-api/documentation/tomtom-maps/v1/product-information/market-coverage · Traffic API market coverage: https://developer.tomtom.com/traffic-api/documentation/tomtom-maps/v1/product-information/market-coverage
- HERE platform release notes (Base plan requires a payment method; Limited plan decommissioned 27 Mar 2025): https://www.here.com/learn/blog/april-2025-platform-release-notes · HERE routing free tier (secondary): https://placematic.com/here-technologies-api-pricing/
- Mapbox pricing: https://www.mapbox.com/pricing · sign-up without a card and trial limits: https://docs.mapbox.com/accounts/guides/signup/ · Directions API (profiles, `depart_at`, limits): https://docs.mapbox.com/api/navigation/directions/ · traffic data: https://www.mapbox.com/traffic-data · Product Terms (Oct 2025) §1.9, §2.10.1, §2.11: https://cdn.prod.website-files.com/609ed46055e27a02ffc0749b/68dddd2815cb3d82685f0096_Mapbox%20Product%20Terms%20(October%201,%202025).pdf

**Navigation links**
- Google Maps URLs (waypoints, `dir_action`): https://developers.google.com/maps/documentation/urls/get-started · Android intents: https://developers.google.com/maps/documentation/urls/android-intents · iOS URL scheme: https://developers.google.com/maps/documentation/urls/ios-urlscheme
- Waze deep links: https://developers.google.com/waze/deeplinks

**Routing, maps, versions**
- OSRM releases (v26.9.0, 1 Sep 2026): https://github.com/Project-OSRM/osrm-backend/releases · OSRM API (trip service combinations, table, route legs): https://project-osrm.org/docs/v5.24.0/api/
- npm registry: `@maplibre/maplibre-react-native` 11.4.0, `expo` 57.0.25, `expo-location` 57.0.20, `expo-task-manager` 57.0.20: https://registry.npmjs.org/
- OpenFreeMap style (HTTP 200): https://tiles.openfreemap.org/styles/liberty

**Pricing data**
- IPT Weekly Fuel Prices (25 / 09 / 2026 table): https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices
- Generator tariff, August 2026 (Annahar, 31 Aug 2026): https://www.annahar.com/lebanon/342933/
- BOFiP `BOI-BAREME-000001` (barème kilométrique): https://bofip.impots.gouv.fr/bofip/2185-PGP.html · Carpooling income and the barème ceiling: https://www.service-public.gouv.fr/particuliers/vosdroits/F36495 · Real expenses capped at the barème: https://www.impots.gouv.fr/particulier/questions/lutilisation-du-bareme-kilometrique-est-elle-obligatoire-pour-evaluer-mes
- ECB euro reference rates (25 Sep 2026, USD 1.1403): https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml

**Project research used (26 Sep 2026)** — `research/03-stack-architecture.md` §5.3; `research/04-geo-realtime-push.md` §0.2, §1–§4; `research/05-security-privacy.md`; `research/08-payments.md` §5.1; `research/09-live-location-safety.md` §1–§5; `research/11-pricing-data.md` §1–§4 and both verification rounds; `research/12-arrival-detection.md` §0–§5; `PLAN.md` v4 (D67–D76, D87, D89, PAY-3, PRC-1–3, LIV-1–4, ARR-1–5, F16, F23, F24, F34, PX1–PX10); sections 02 and 03 of this design (as read on 27 Sep 2026).
