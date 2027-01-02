# 02 · Architecture

> Sources: design 01 §2–§4, design 08 §3. Written at: B22 (v1, at the G-F gate), B51 (core), B105 (complete). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Components

```mermaid
flowchart TB
  app[Mobile app: Expo, React Native]
  con[Console: React SPA]
  idp[Identity provider]
  subgraph host[Backend host: Docker Compose]
    caddy[Caddy: TLS, limits, static files]
    gw[Envoy gateway]
    auth[Auth: GoTrue]
    rest[PostgREST]
    rt[Realtime]
    st[Storage]
    fn[Edge Functions]
    db[(PostgreSQL 17)]
  end
  push[Expo push service]
  app --> caddy
  con --> caddy
  app --> idp
  auth --> idp
  caddy --> gw
  gw --> auth & rest & rt & st & fn
  auth & rest & rt & st --> db
  fn --> gw
  db -->|pg_net| fn
  fn --> push --> app
```

| Component         | Role                                                                                                       | Source                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Mobile app        | The member's client. Logic goes through `@cousj/api-client` and is parsed by `@cousj/schemas`              | `apps/mobile`, `packages/`               |
| Console           | Staff web client; writes only through `admin_*` RPCs                                                       | `apps/console`                           |
| Caddy             | TLS, rate limits, security headers, logs without query strings, the console, tiles and `www` files         | `infra/caddy`                            |
| Supabase services | Gateway, Auth, REST, Realtime, Storage, Edge Functions, pooler, Studio; upstream compose vendored unedited | `infra/supabase-docker`, `infra/compose` |
| PostgreSQL 17     | All state, the business rules (RPCs), scheduled jobs                                                       | `supabase/migrations`                    |
| Keycloak          | Stand-in identity provider on local, CI and staging                                                        | `infra/keycloak`                         |

Edge Functions on main:

| Function                                       | Does                                                                                                                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip-quote`                                   | Route quotes for publishing, inserting a stop, inviting and pins, and the `refine` mode for search and passenger pins. The `edit` mode quotes a driver's new departure; the app calls it from Edit trip |
| `search-trips`                                 | A search with the member's token: runs `search_trips` and asks `trip-quote` to refine the ranking; holds no service key ([chapter 09](09-matching-maps-routing.md#search-and-ranking))                  |
| `notify-dispatch`, `push-receipts`             | Send due notifications through the Expo push service; drop dead tokens                                                                                                                                  |
| `eta-live`                                     | Drive time of each leg for the driver of an active live session; the driver's app calls it while sharing (`live-task.test.ts`)                                                                          |
| `fuel-price-fetch`                             | Reads the public fuel price page (extra X3); not woken while `features.pricing` is off                                                                                                                  |
| `export-my-data`, `export-sweep`               | Build a member's data export; remove expired files                                                                                                                                                      |
| `media-upload`, `get-media-url`, `media-sweep` | Extra X1, switched off: store a member's profile photo without its metadata, give a ten-minute link to who may see it, delete photos nothing holds                                                      |
| `ops-health`                                   | Health summary for the watchdog, behind a token                                                                                                                                                         |

The driver's app calls `eta-live`, and the passenger's trip-day screen shows the live pickup range and "Running late"; the trip page, Home and search results keep planned times (step B38b). OSRM is a private container in both compose files, behind the `routing` profile, which a host turns on only once a graph is installed on it; staging has had one since 26 December 2026 (step B15; [chapter 09](09-matching-maps-routing.md)).

## Communication matrix

As main configures it. The design's full matrix is [01 §4](../design/01-architecture.md).

| From → to                                      | Transport            | Authentication                       | Data                                                                           |
| ---------------------------------------------- | -------------------- | ------------------------------------ | ------------------------------------------------------------------------------ |
| App (system browser) → identity provider       | HTTPS                | The member's credentials             | Sign-in only (PKCE code flow)                                                  |
| Auth → identity provider                       | HTTPS                | Client ID and secret                 | Code for tokens                                                                |
| App, console → `api.*` (Caddy → gateway)       | HTTPS, WSS           | Publishable key and the user's token | All app data                                                                   |
| App → `tiles.*`                                | HTTPS                | None                                 | Public map files                                                               |
| Database → Edge Functions (`pg_net`)           | HTTP inside the host | HMAC-signed `x-internal-auth` header | Wake-up calls                                                                  |
| Edge Functions → REST (`svc` schema)           | HTTP inside the host | Server secret key                    | Outbox, quotes, health                                                         |
| `notify-dispatch`, `push-receipts` → Expo push | HTTPS                | Expo access token                    | Push token, notification text and target; for `push-receipts`, ticket ids only |
| App → Waze or Google Maps                      | On-device link       | None                                 | The trip's stops, on the user's tap                                            |
| GitHub Actions → staging host                  | SSH                  | A key that can run only `deploy.sh`  | A commit id; map files                                                         |
| `uptime-probe` → public hosts                  | HTTPS                | Token for `ops-health`               | Status only                                                                    |

Local development uses plain HTTP on the developer's machine and network. Only the development build allows it, and `tools/checks/cleartext-guard.ts` checks the staging and production configurations.

## Trust boundaries

The threat model is in the [security dossier](../sd/03-threat-model.md); the boundaries come from [design 08 §3](../design/08-security-privacy.md).

| Boundary                      | What is trusted                                | How it is enforced                                                                                                                                               |
| ----------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phone and browser             | Nothing they send                              | RLS on reads; every state change is a `SECURITY DEFINER` RPC with a caller check; no client INSERT, UPDATE or DELETE (pgTAP in `supabase/tests/rls/` and `rpc/`) |
| Internet → host               | Only Caddy's ports 80 and 443 (and SSH by key) | Every other published port binds `127.0.0.1` (`tools/checks/compose-guard.ts`, `compose-guard.test.ts`; SSH settings: `host-scripts.test.ts`)                    |
| Members → `svc` and `private` | No access                                      | `svc` is for the service role; `private` is not exposed by REST                                                                                                  |
| Realtime                      | Private channels only                          | Policies on `realtime.messages` for `user:`, `trip:`, `conversation:` and `live:` topics; a trigger keeps `private_only` on (`host-scripts.test.ts`)             |
| Identity provider             | Authentication, not authorisation              | Authorisation reads `auth.uid()` and role tables, never e-mail or `user_metadata` (the sign-up hook is the one recorded exception; `supabase/tests/hooks/`)      |
| Third parties                 | Minimal data                                   | See the matrix above                                                                                                                                             |

Live positions are Realtime client broadcasts on a per-session `live:` topic. No table stores a position.

## The core loop

Publishing a trip:

```mermaid
sequenceDiagram
  participant D as Driver app
  participant F as trip-quote
  participant P as PostgreSQL
  D->>F: departure pin, campus, direction, time
  F->>F: route (OSRM, or straight-line estimate)
  F->>P: svc: store the quote
  F-->>D: quote id and times
  D->>P: publish_trip(quote, seats, request id)
  P-->>D: trip
```

Request and acceptance:

```mermaid
sequenceDiagram
  participant R as Passenger app
  participant P as PostgreSQL
  participant N as notify-dispatch
  participant D as Driver app
  R->>P: search_trips(pin, campus, direction)
  R->>P: create_ride_request
  P->>P: notification and outbox rows
  P->>N: pg_net wake-up
  N-->>D: push (needs device credentials, B13c)
  D->>P: quote the new stop, then accept_ride_request
  P->>P: booking, stop, conversation in one transaction
  P-->>R: broadcast and notification
```

Trip day:

```mermaid
sequenceDiagram
  participant D as Driver app
  participant T as Realtime
  participant P as PostgreSQL
  participant R as Passenger app
  D->>P: start_trip, start_live_session
  D->>T: position broadcasts (not stored)
  T-->>R: position
  R->>D: shows the pickup code
  D->>P: submit_pickup_code or mark_boarded
  D->>P: report_arrival (tap or campus geofence)
  P->>P: trip-tick completes after the contest window
```

No sequence above is a record of a run on a phone or on staging.
