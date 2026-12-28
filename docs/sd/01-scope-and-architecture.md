# 01 · Scope and architecture

> Sources: 08 §24 (chapter 1); 08 §3. Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Scope

In scope: the mobile app, the staff console, the database with its functions and policies, the Edge Functions, the deployment files and the build pipeline. Out of scope: USJ's Microsoft tenant, USJ's network and WAF, the phone's operating system, and the third-party map applications the app can hand a route to.

Version 1 covers trips between a member's area and one USJ campus. A passenger joins a trip a driver already makes. Real money is not handled. Pricing, ratings, vehicles, the test wallet and the server side of photos are built in part or whole and switched off.

## Components

```mermaid
flowchart LR
  App[Mobile app] -->|HTTPS, WSS| Edge[Caddy]
  Console[Staff console] -->|HTTPS| Edge
  App -->|system browser| IdP[Identity provider]
  Edge --> GW[API gateway]
  GW --> Auth[Auth] & REST[PostgREST] & RT[Realtime] & ST[Storage] & Fn[Edge Functions]
  Auth & REST & RT & ST & Fn --> DB[(Postgres + PostGIS)]
  Fn --> Push[Expo Push]
  Auth --> IdP
```

| Component      | Role                                                                                                                                                                                             | Defined in                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Caddy          | TLS, security headers, per-IP limits, filtered logs, console and tile files                                                                                                                      | `infra/caddy/`                                                                                          |
| Envoy          | API gateway                                                                                                                                                                                      | `infra/compose/docker-compose.cousj.yml`                                                                |
| GoTrue (Auth)  | Sign-in, sessions, the two auth hooks                                                                                                                                                            | the same file; `supabase/config.toml`                                                                   |
| PostgREST      | The data API: reads under RLS, writes through functions                                                                                                                                          | `supabase/migrations/`                                                                                  |
| Realtime       | Private channels: notifications, trip, chat and live position                                                                                                                                    | `infra/realtime/tenant.json`                                                                            |
| Storage        | `exports`, `fuel-snapshots` (extra 3, off) and `avatars` (extra 1, off)                                                                                                                          | `supabase/migrations/*_b43_data_export_request.sql`, `*_b69_pricing_settings.sql`                       |
| Edge Functions | `trip-quote`, `search-trips`, `eta-live`, `export-my-data`, `export-sweep`, `fuel-price-fetch`, `notify-dispatch`, `push-receipts`, `ops-health`, `media-upload`, `get-media-url`, `media-sweep` | `supabase/functions/`                                                                                   |
| Postgres 17    | Data, rules, scheduled jobs                                                                                                                                                                      | `supabase/migrations/`                                                                                  |
| Keycloak       | Test identity provider (local, CI, staging only)                                                                                                                                                 | `infra/keycloak/`                                                                                       |
| OSRM           | Road routing                                                                                                                                                                                     | both compose files, `routing` profile, off until a graph is installed; graph recorded on staging 26 Dec |

A route graph was put on the staging host on 26 December 2026 ([TD chapter 09](../td/09-matching-maps-routing.md), B15), and a deploy starts the routing service when a graph is there. No check of a route answered on staging is recorded. Without a graph, a quote is a straight-line estimate (`supabase/functions/trip-quote/index.ts`). Its compose service publishes no port and logs warnings only, since its request addresses carry coordinates ([ADR 0024](../adr/0024-routing-engine-image.md)).

## Trust boundaries

The numbering follows [design 08 §3](../design/08-security-privacy.md).

| Boundary              | What crosses it                             | Rule applied                                                                             |
| --------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| TB1 Member's phone    | Every request                               | Untrusted. Access decisions are made on the server                                       |
| TB2 Identity provider | Sign-in and claims                          | Trusted for identity; tenant, account type and domain are re-checked                     |
| TB3 Backend           | Public traffic reaches Caddy                | Other ports bind to localhost or the container network (`tools/checks/compose-guard.ts`) |
| TB4 Own services      | Routing calls                               | Not public                                                                               |
| TB5 Third parties     | Push messages to Expo, then Google or Apple | Generic text and identifiers only                                                        |
| TB6 Staff console     | Privileged calls                            | Own origin, strict CSP, a live staff role on every call                                  |
| TB7 Supply chain      | Source, dependencies, builds                | [Chapter 14](14-supply-chain-and-sdlc.md)                                                |

The traffic provider (extra 2) is switched off by default. The mock wallet server of earlier drafts is not built (the test wallet is only a ledger in the database), and no error-tracking server is run (ADR 0017).

## Environments

| Environment | Where it runs                         | Sign-in                        | Data         |
| ----------- | ------------------------------------- | ------------------------------ | ------------ |
| local       | Developer machine or cloud VM, Docker | Keycloak realm `usj-dev`       | Fictitious   |
| CI          | GitHub-hosted runners                 | Keycloak                       | Fictitious   |
| staging     | Google Cloud trial VM                 | Keycloak                       | Fictitious   |
| production  | Not deployed                          | Microsoft Entra ID, USJ tenant | Real members |

The design planned a second staging provider, our own Entra test directory. It is not used: `infra/compose/staging.plain.env` enables Keycloak only (decisions log, 17 Dec 2026).

`infra/scripts/preflight.sh` refuses a production configuration that enables Keycloak or the development profiles.

## Hosting and data location

| Data                          | Location                                                                                                                                                                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staging database and files    | Google Cloud, zone `europe-west1-b` (ADR 0017). Fictitious data only                                                                                                                                                                                                    |
| Staging encrypted backups     | Azure Blob in a European region, on the student's storage ([runbook](../runbooks/backups.md)). The first scheduled staging backup that passed ran on 24 Dec 2026 at 00:30 UTC, as reported by the project owner (decisions log; no output kept). No restore on the host |
| Production                    | To be hosted by USJ. Not decided or deployed                                                                                                                                                                                                                            |
| Push notifications in transit | Expo's service, then Google or Apple                                                                                                                                                                                                                                    |
| Source code and CI            | GitHub (public repository, no personal data)                                                                                                                                                                                                                            |

TODO(docs): production hosting and data location once STI decides, B106.
