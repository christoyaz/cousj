# 15 · Dependencies, licences and costs

> Sources: design 01 §3.1, §17; generated (the licence report, 09 §9.3). Written at: B51 (the licence and openness register), B105 (complete); a PR that adds a dependency updates it (09 §3.6). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

This chapter lists what main uses. The design's register ([01 §3.1](../design/01-architecture.md)) adds the reasons for each choice and the planned items; versions here are the ones pinned on main. PostgreSQL requirements are in [chapter 04](04-data-model.md).

**Class:** _open_ (OSI-approved or open data, style or font licence) · _free service_ (closed, no charge for our use) · _paid_.

## Server components

Versions: [`infra/compose/images.lock`](../../infra/compose/images.lock). Licences as recorded in the design register.

| Component                                                                                    | Role                                                                                                                  | Licence                                                              | Exit path                                            |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------- |
| PostgreSQL 17 (`supabase/postgres` 17.12.0.002), PostGIS and contrib extensions              | the only database                                                                                                     | PostgreSQL; PostGIS GPL-2.0-or-later (server side, used through SQL) | another PostgreSQL 17 with the extensions (untested) |
| GoTrue v2.199.0                                                                              | sign-in and sessions                                                                                                  | MIT                                                                  | open                                                 |
| PostgREST v14.18, Realtime v2.177.1, Storage API v1.98.7, edge-runtime v1.79.2               | REST, realtime, files, functions                                                                                      | MIT, Apache-2.0, Apache-2.0, MIT                                     | open                                                 |
| Supavisor 2.10.2, Envoy v1.39.6, postgres-meta v0.100.1, Studio 2026.11.30, imgproxy v4.0.25 | pooler, gateway, admin tools, images                                                                                  | Apache-2.0                                                           | open                                                 |
| Caddy 2.11.9 with `caddy-ratelimit`                                                          | TLS, routing, static files, rate limits                                                                               | Apache-2.0                                                           | open                                                 |
| Keycloak 26.8.3                                                                              | stands in for USJ's Microsoft sign-in (local, CI, staging only)                                                       | Apache-2.0                                                           | replaced by Entra ID in production                   |
| restic 0.19.1                                                                                | encrypted backups                                                                                                     | BSD-2-Clause                                                         | open                                                 |
| OSRM, Planetiler, PMTiles                                                                    | routing (compose profile off until a host has a graph, [ADR 0024](../adr/0024-routing-engine-image.md)) and map tiles | BSD-2-Clause, Apache-2.0, BSD-3-Clause                               | open                                                 |
| `coraza-caddy` 2.6.2 (OWASP Coraza) and OWASP Core Rule Set 4.25.3                           | local test WAF only, not deployed ([ADR 0026](../adr/0026-test-waf.md))                                               | Apache-2.0                                                           | dropped without effect on the service                |

Tools run in CI, on a host or by hand, and one library vendored in the Edge Functions; none is shipped in the app or the console:

| Tool                                          | Role                                                                                                                                              | Licence                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| k6 2.4.0 (container)                          | load test, run by hand ([ADR 0032](../adr/0032-k6-load-test.md))                                                                                  | AGPL-3.0, run unmodified, nothing shipped     |
| Trivy 0.77.0                                  | scan of the pinned images, run by hand ([ADR 0034](../adr/0034-trivy-image-scan.md))                                                              | Apache-2.0                                    |
| ZAP 2.17.1 and testssl.sh 3.2 (containers)    | web and TLS scan ([ADR 0028](../adr/0028-web-scanners.md))                                                                                        | Apache-2.0 and GPL-2.0                        |
| `node:24.23.0-alpine3.23` (image)             | builds the console and makes the host's keys ([ADR 0022](../adr/0022-key-script-node-image.md), [ADR 0023](../adr/0023-console-build-on-host.md)) | MIT; Alpine packages MIT, GPL-2.0 and similar |
| jpeg-js 0.4.4, vendored in the Edge Functions | photo upload ([ADR 0035](../adr/0035-vendored-jpeg-js.md))                                                                                        | BSD-3-Clause and Apache-2.0                   |

The vendored Supabase compose is Apache-2.0 (`infra/supabase-docker/VERSION`). GlitchTip and Sentry are not used.

## Libraries shipped in the app and the console

Direct dependencies; licences as printed by `pnpm licenses list` on 23 Dec 2026.

| Libraries                                                                                                                                                                                                                                 | Licence                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Expo SDK 57 modules, React 19, React Native 0.86, expo-router, react-native-paper, reanimated, gesture-handler, screens, safe-area-context, worklets, MapLibre React Native 11.4.0, `@gorhom/bottom-sheet`, async-storage, datetimepicker | MIT                        |
| supabase-js, TanStack Query, zod, i18next, react-i18next                                                                                                                                                                                  | MIT                        |
| Console: react-router, Radix dialog and toast, clsx, tailwind-merge, get-nonce                                                                                                                                                            | MIT                        |
| Console map preview: maplibre-gl, pmtiles                                                                                                                                                                                                 | BSD-3-Clause               |
| Console: class-variance-authority · lucide-react · Inter font (`@fontsource-variable/inter`)                                                                                                                                              | Apache-2.0 · ISC · OFL-1.1 |
| Mobile: Inter font (`@expo-google-fonts/inter`)                                                                                                                                                                                           | MIT AND OFL-1.1            |

## The licence check

[`tools/checks/licences.ts`](../../tools/checks/licences.ts) runs in every pull request. It accepts OSI-approved licences and ODbL-1.0, CC-BY-4.0, CC0-1.0 and OFL-1.1; it refuses GPL, AGPL and LGPL in the app or console bundles. On 23 Dec 2026 it reported `OK (865 packages, 604 shipped in the app or the console)`. That shipped count left out what the apps ship through workspace packages; since 24 Dec 2026 it is counted (the report below lists what ships).

It checks npm packages only, not container images, and it does not check that each external host has a register row.

Exceptions ([`security/licence-exceptions.yaml`](../../security/licence-exceptions.yaml), each with a review date of 18 Apr 2027):

| Item          | Licence                                                    | Why accepted                                                              |
| ------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| `@sentry/cli` | FSL-1.1-MIT (not OSI)                                      | a stale entry: the package is no longer installed (no Sentry SDK is used) |
| Semgrep image | LGPL-2.1 engine; the image also holds a proprietary binary | CI only; only the LGPL engine runs                                        |
| splinter SQL  | none stated                                                | database advisor, fetched at a pinned commit in CI, never copied          |

The generated licence report (design 09 §9.3) is [`docs/generated/licences.md`](../generated/licences.md): a dated snapshot of the production npm packages, written by hand with `node tools/docs/licences.ts` after `pnpm install`, not checked for drift. It does not cover container images, Deno imports, native libraries or development dependencies. A software bill of materials comes from `pnpm sbom` ([ADR 0004](../adr/0004-sbom-tool.md)).

## Map data, style, fonts and icons

| Item                                             | Licence                                 |
| ------------------------------------------------ | --------------------------------------- |
| OpenStreetMap data (Geofabrik extract)           | ODbL-1.0, attribution shown             |
| OpenMapTiles schema; OSM Liberty style           | BSD-3-Clause (code), CC-BY-4.0 (design) |
| Noto Sans, Inter                                 | OFL-1.1                                 |
| Material Design Icons, Maki, OpenFreeMap sprites | Apache-2.0, CC0-1.0, MIT                |

## External services

| Service                                                            | Class                                      | Data it sees                                                      | Exit path                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Microsoft Entra ID (USJ's tenant, production; not connected today) | free service to us                         | name, e-mail, directory ids                                       | required by the brief; Keycloak outside production                             |
| Expo push service                                                  | free service                               | push token, a generic text                                        | direct FCM and APNs (designed, not built); the in-app inbox works without push |
| IPT fuel price page (extra X3)                                     | free                                       | nothing about members; not called while `features.pricing` is off | manual entry by an admin (database call)                                       |
| Firebase Cloud Messaging, Apple Push                               | free service; Apple needs the paid program | token, generic payload                                            | none: platform-imposed                                                         |
| EAS Build, Codemagic                                               | free tiers                                 | source code                                                       | local Gradle build; Xcode on a Mac                                             |
| GitHub and Actions                                                 | free through the student plan              | source code, CI logs                                              | the git history moves to another forge; workflows need porting                 |
| Google Cloud free trial (staging host)                             | free trial credit                          | fictitious data only                                              | any Ubuntu VM with the same compose                                            |
| Azure for Students (backup storage)                                | free credit                                | encrypted backups                                                 | any restic back end                                                            |
| DuckDNS, Let's Encrypt                                             | free                                       | host name and address                                             | `sslip.io`; STI's certificates                                                 |
| Geofabrik download                                                 | free                                       | nothing sent                                                      | any OSM extract                                                                |
| Mapbox (extra X2)                                                  | paid beyond a free tier                    | not used: no adapter is built                                     | the free ETA model (built)                                                     |
| Licensed wallet partner (extra X6)                                 | paid, USJ's contract                       | not used: the test wallet moves no real money                     | —                                                                              |

## Costs

**Competition period: nothing paid out of pocket** is the design's rule (01 §17). The staging host draws on a free trial credit (estimated at about US$59 a month from a US$300 credit, [ADR 0017](../adr/0017-staging-host-and-stack.md) and design 01 §17.1); the account is not upgraded. Backup storage draws cents from a student credit. The other services are on free tiers.

**Production at USJ (estimates from design 01 §17.2):**

| Item                           | Cost                                                                   | Why paid or proprietary                                                |
| ------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Software licences              | US$0                                                                   | —                                                                      |
| One VM (8 vCPU, 32 GB, 250 GB) | USJ's own virtualisation                                               | hosting                                                                |
| Domain and certificates        | US$0 (USJ sub-domain; ACME or USJ's contract)                          | —                                                                      |
| Entra ID                       | included in USJ's Microsoft 365; group assignment may need Entra ID P1 | mandated sign-in                                                       |
| Apple Developer Program        | US$99 a year, or waived for eligible institutions                      | required to distribute on iOS and to push                              |
| Google Play account            | US$25 once                                                             | required to publish on Play                                            |
| WAF                            | USJ's existing product                                                 | USJ's perimeter                                                        |
| Operations                     | STI staff time                                                         | [deployment guide, chapter 15](../dg/15-operations-and-maintenance.md) |

Prices are the design's readings of the vendors' pages (dated sources in design 01); check them again before buying.

## Adding a dependency

A new dependency or paid service needs an ADR, an allowed licence and a cost row ([ADR index](../adr/README.md)), and a row here.
