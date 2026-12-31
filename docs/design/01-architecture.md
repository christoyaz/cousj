# CoUSJ design, section 01: architecture and environments

| | |
|---|---|
| Status | Design for Step 0 (before any code). Written Sun 27 Sep 2026; amended by the student answers of Mon 28 Sep 2026 (**free hosting only**: AR-2, AR-3, §3, §5.1, §5.4, §5.6, §7, §8, §13, §14, §17, §20), then by the **hosting order of 28 Sep: Oracle first** (the option letters now follow the try order: **(a) Oracle Cloud Always Free, (b) Azure for Students, (c) the PC**; every timer item is marked "only if Azure"; the idle-reclaim design is §5.4.6) |
| Campus update, Fri 2 Oct 2026 | Version 1 covers every USJ campus (index S0-30) and the map style is D, "calmed Google-like" (S0-21). Changed here: §3 tiles row (Liberty, its licences); §5.5 pilot column; §9.1 the Lebanon extract covers every campus, golden routes per campus; §9.3 the style base, the map-lab tool, the attribution line; §14.2 the coordinate pattern of the log-grep test (latitudes 33–34, longitudes 35–36); §15.1–§15.2 the load model and the cached routes per campus; OQ-8; New names |
| Campus update fixes, Fri 2 Oct 2026 | Verifier fix: the AR-5 row of §0 escaped its `\|` (the code span split the row into four cells against the three-column header). No content change |
| Addendum, Wed 7 Oct 2026 (ADD-AUTH, ADD-TECH, ADD-SEC) | USJ's further instructions (`00-brief-addendum-2026-10-07.md`) and gap-check actions 3, 4, 5, 7 and 8 (`design/addendum-2026-10-07-gap-check.md`). Changed here: Precedence; AR-4 (TLS at USJ's WAF); §3 (the Keycloak, Uptime Kuma and test-WAF rows); new **§3.1** (licence and openness register) and **§3.2** (PostgreSQL requirements); §4 rows 11 and 19; §5.4.4 (the `waf` profile); §5.5 (an edge row); §5.6.3 (an open-source tunnel fallback); §6.2 (GoTrue's built-in `keycloak` provider; `TRUSTED_PROXY_CIDRS`, the edge rate values, the WAF variables); §6.5 `profile-guard`; §7.1 (`waf-*` labels); §7.2 (the console CSP's owner, 06 §6.2; limits on the full client IP; the client-IP chain; `/healthz`); **§7.4 new** (running behind a WAF, the STI integration sheet, the WAF lane); §8.2 (Keycloak on PostgreSQL in staging; no PKCE on the GoTrue leg; five flat mappers); §8.3 (the `mail` attribute, scopes without `offline_access`, the console's post-logout URI, "Options checked"); §8.4 and the new **§8.4.1** (the STI registration checklist); §10.1 (push is platform-imposed); §11 (one photo format, JPEG; one write path, `media-upload`; one URL lifetime, 10 min); §12 (the Realtime protocol version); §13.1 (USJ's backup tapes); §14.4 (`/healthz`); §16 (iOS builds are platform-imposed); §17 (openness note, WAF rows, the §17.2 licence row corrected); AC-ARCH-17, AC-ARCH-18; ARCH-6, ARCH-16; OQ-4 (a note), OQ-9, OQ-WAF-1 … OQ-WAF-4; New names; Sources |
| Live location in the core, Thu 8 Oct 2026 (S0-58) | The student moved live location, arrival detection and the late-arrival marks from extra 2 into the core (index S0-58): the driver's position is shared with the trip's booked passengers from Start trip until the trip ends, on every trip, as a condition of offering rides; positions are still never stored and never leave the self-hosted Realtime. Changed here: §2 (the live-location paragraph), §12 (the positions line), §15.1 (the Realtime messages row). Extra 2 keeps only the traffic provider, so the Mapbox rows and labels (§2 diagram, §3, §3.1, §4 row 7, §5.5, §6, §9.2, §17, ARCH-14) are unchanged |
| Precedence | `00-brief-verbatim.md` and its addendum `00-brief-addendum-2026-10-07.md` (added Wed 7 Oct 2026) > `APP-CONCEPT.md` v2 > this file > research 03/04/05/07–12 and PLAN v4 (reference only; PLAN's weeks and hours are superseded) |
| Owns | Components and how they talk, environments (local, CI, staging, production), config and secrets, hostnames and TLS, identity per environment, routing and tiles hosting, push delivery, Storage buckets, backups, observability, scaling, iOS/Android build lanes, the cost table |
| Does not own | Table and column names (data-model section), RPC logic and jobs (section 03, domain logic), RLS policies (security section), screen design (UI section). Where this file needs a name from them it uses the shared list, and it lists new names at the end |
| Legend | **[V]** verified from the cited source (read on 27 Sep 2026 unless stated) · **[V-2nd]** secondary source only · **[I]** inferred · **[U]** unknown: a spike or a question settles it |

---

## 0. Decisions at a glance

| # | Decision | Why |
|---|---|---|
| AR-1 | **Staging is the same self-hosted Docker Compose stack as production**, on one host (a free VM, or the student's PC for demos: AR-2). It is not Supabase Cloud | The deliverable is a stack USJ can run itself (brief: "déploiement réel", "code source complet"). Staging then proves the production path every day, not once at the end. It never pauses, it has no 1-day log limit, session time-boxing is free, and no third party logs our users' IPs (§5.4, §5.6) |
| AR-2 | **Staging host: free options only** (the student's answer of Mon 28 Sep 2026, OQ-1 and OQ-3): no paid server, no bought domain. In order (hosting order of 28 Sep: Oracle first): **(a) Oracle Cloud Always Free**, one Ampere A1 (2 OCPU / 12 GB): the **full profile** (≈ 5.3 GB; ≈ 4.6 GB without GlitchTip, ADR 0017, amended Fri 18 Dec 2026), **24/7**, no timer; **(b) Azure for Students credit** (no card), **only if (a) fails**: the **lean profile** (≈ 3.4 GB) on a B2als v2 (2 vCPU / 4 GB) run on the 07:00–23:00 timer; **(c) the student's PC** running the production compose behind Tailscale Funnel, the demo backup. A free hostname (DuckDNS, or the tunnel's own name) replaces the domain (§7.1). Everything stays $0 | (a) holds the full stack 24/7 for $0 [V]: Oracle checks a card at sign-up but does not charge it unless the account is upgraded [V], its A1 capacity can be scarce [V], and an idle A1 may be reclaimed, which the real 24/7 stack avoids honestly (§5.4.6). The US$100 credit cannot carry an 8 GB host 24/7 from B16 to 28 Feb 2027 (§5.6.1), so (b) trims the stack and runs on a timer; (c) needs no sign-up but lives only while the PC is on. Supabase's 8 GB recommendation [V] is met by (a) and (c), its 4 GB minimum by (b) (§5.6.3) |
| AR-3 | **The Azure for Students credit is used where it fits:** off-site encrypted backups in Blob storage, the home of **our own Entra test directory**, and, only if Azure hosts staging, option (b)'s VM. The watchdog is a GitHub Actions scheduled probe (`uptime-probe`), so no credit pays a watchdog IPv4; Uptime Kuma on a free-hours VM is optional (§14.4) | No card needed [V]; when the credit is used up the subscription is disabled, not billed [V]; 750 free B-series hours a month [V-2nd]; cool blob storage costs $0.01 per GB a month [V] |
| AR-4 | **TLS terminates at Caddy on every deployed cloud host.** Nothing listens publicly except 80 (redirect only) and 443. Every other port is bound to `127.0.0.1` or to the Docker network only. On the PC demo host (AR-2 option c) nothing listens publicly at all: Tailscale Funnel terminates TLS on the same PC and hands the stream to Caddy on 127.0.0.1 (§7.2; verifier fix, 28 Sep 2026). In production behind USJ's WAF, TLS may end at the WAF and be re-encrypted to Caddy, or reach Caddy as plain HTTP on an isolated network: STI's choice (§7.4; amended Wed 7 Oct 2026, ADD-SEC) | Brief: "Chiffrement des communications … (HTTPS/TLS)". Docker-published ports bypass `ufw`, so binding them to localhost is mandatory (§5.4.3) |
| AR-5 | **One identity switch, no code change:** `AUTH_PROVIDER = keycloak \| azure`, read by the app from the public config, with GoTrue provider settings and the allowed tenant list set per environment | APP-CONCEPT §2 (sign-in); research 07 A.4 #4 |
| AR-6 | **OSRM and tiles are self-hosted in every deployed environment**, with no calls from the app to OSM, OpenFreeMap or Protomaps servers | No SLA on public servers [V, research 04]; tile requests reveal a user's IP and viewing area; coordinates must never reach a third-party log |
| AR-7 | **Logs carry no PII:** masked IPs, no query strings, no coordinates, no request bodies, `log_parameter_max_length = 0` in Postgres, and no error event leaves any device or server (§14.3) | Brief: data protection; Law 81/2018; research 05 §7.4.6, 09 §3.5 |
| AR-8 | **Push goes through Expo Push behind a `PushProvider` interface**; the in-app inbox is the source of truth. Without an Apple team, iOS gets the inbox and simulator-injected pushes only | APP-CONCEPT §2 (notifications, iOS) |
| AR-9 | **iOS lane: Codemagic** (250 free macOS M2 minutes a month) builds for the simulator, runs Maestro and records video; **EAS** simulator builds are the build-only backup; GitHub `macos-26` is the third option | Verified free tiers (§16) |
| AR-10 | **Secrets never enter the repo, prompts or Claude's hands.** Committed `.env.example` files hold names only; values live on the host, in GitHub Environments and in EAS; the student generates and pastes them | Brief (security); global rule: Claude never writes `.env` or secrets |

---

## 1. Principles every step keeps

1. **Production parity.** Local runs the Supabase CLI stack (for fast resets and `supabase test db`). CI, staging and production run the same migrations, the same Edge Functions and the same pinned images. Staging and production also run the same compose files.
2. **TLS on every hop that leaves a host.** Inside one host, containers talk plain HTTP on a private Docker network that never touches a wire. When production splits across two VMs, the hop between them uses TLS (`sslmode=verify-full`) or WireGuard (§15.3).
3. **Config, not code.** An environment differs only by `.env` values, by `APP_ENV`, and by public-config rows. A CI check proves this (§6.5).
4. **Fictitious data outside production.** Seeds refuse `APP_ENV=production`. Production refuses seed sentinels (the `.test` e-mail domain and the fake tenant IDs of §8.2).
5. **No coordinates or PII in URLs.** Every RPC that carries a location or a person is a `POST` with a JSON body (section 03 §1.1). OSRM is never exposed publicly.
6. **Fail soft.** Every external dependency has a documented degradation (§14.6).
7. **Everything pinned.** Images by digest, npm by lockfile, Actions by commit SHA, the Expo SDK at 57 (≥ 57.0.23).

---

## 2. Component diagram (text)

```
                          ┌──────────────────────────── Identity providers (by environment) ───────────────────────────┐
                          │ production: USJ Entra ID, tenant 2ad96934-43e5-41c2-9761-f335fe214cc3                      │
                          │ staging:    our own Entra test directory (fake users)   +   Keycloak realm "usj-dev"       │
                          │ local / CI: Keycloak realm "usj-dev" (container, fictitious personas)                      │
                          └───────────▲─────────────────────────────────────────────────▲───────────────────────────────┘
      (1) authorize page in the system browser, HTTPS │                                 │ (2) code → tokens, server to server, HTTPS + client secret
┌───────────────────────────┐                         │                                 │
│ CoUSJ mobile app          │─────────────────────────┘                                 │
│ Expo SDK 57, RN, TS       │   (3) HTTPS + WSS   ┌──────────── Host: free staging host / USJ VM (Compose) ────────────┴───────────┐
│ Android 8+ / iOS 16.4+    │───────────────────► │ Caddy :443  (TLS 1.2/1.3, HSTS, masked-IP logs, no query strings)                │
│ MapLibre RN · expo-notif. │                     │  ├─ api.*      → Envoy :8000 (127.0.0.1) → Auth (GoTrue) · PostgREST · Realtime ·│
└──┬───────▲────────────────┘                     │  │               Storage (+ imgproxy) · Edge Functions (Deno)                    │
   │       │                                      │  ├─ console.*  → admin console SPA (React + Vite, static, strict CSP)           │
   │       │ (12) push                            │  ├─ tiles.*    → lebanon.pmtiles + style.json + glyphs + sprites (static)       │
   │       │                                      │  ├─ www.*      → privacy notice, account-deletion page, .well-known files       │
   │       │                                      │  ├─ idp.*      → Keycloak           (NOT in production; /admin blocked)         │
   │       │                                      │  └─ pay.*      → MockWallet service (extra 6; NOT in production)                │
   │       │                                      │ Postgres 17 + PostGIS 3.3 + pg_cron + pg_net + pgTAP + Vault   (Docker net only) │
   │       │                                      │ Supavisor pooler (127.0.0.1)  ·  Studio (127.0.0.1, SSH tunnel only)             │
   │       │                                      │ OSRM :5000 (Docker net only; Lebanon car graph, MLD)                             │
   │       │                                      │ backup job (pg_dump / WAL-G + restic) ──(10) HTTPS──► off-site encrypted repo     │
   │       │                                      └──────┬──────────────────┬──────────────────┬───────────────────┬─────────────┘
   │       │                                             │ (6) HTTPS        │ (7) HTTPS         │ (8) HTTPS          │ (9) HTTPS (extra 6)
   │   FCM / APNs ◄──── Expo Push service ◄──────────────┘   Mapbox Directions     IPT fuel page +      licensed wallet partner
   │                                                          (traffic, X2, opt-in) BDL rate (extra 3)   (production only, later)
   │ (4) HTTPS Range requests → tiles.*
   └─(11) "Naviguer": a deep link hands the stops to Waze or Google Maps on the phone (leaves CoUSJ; user action)

Watchdog (GitHub Actions `uptime-probe`; Uptime Kuma optional, §14.4) ──(13) HTTPS probes──► every public hostname + certificate expiry
Build and delivery: GitHub Actions (Linux) · Codemagic (macOS M2, iOS simulator) · EAS Build ──(14) SSH, manual approval──► staging
Admin console users (moderators, admins): browser ──(3') HTTPS──► console.* and api.* (same Auth, role-checked by RLS and RPCs)
```

**Live location (core since Thu 8 Oct 2026, S0-58; was extra 2)** adds no component: the driver's app sends positions as Realtime **client** Broadcast messages on a private per-session topic. Realtime does not store client broadcasts [V, research 09 §3.1], and positions never go through Caddy logs, PostgREST or Postgres tables.

---

## 3. Component catalogue

Versions are the current releases on 27 Sep 2026. The build pins each image **by digest** in `infra/compose/images.lock` and records the tag next to it.

| Component | Image / package (current) | Licence | Role | Runs in | RAM budget (staging) |
|---|---|---|---|---|---|
| Caddy | `caddy:2.11.4` (custom build with `caddy-ratelimit` from the security step on) | Apache-2.0 [V] | TLS, routing, headers, static files, rate limits, redacted access logs | staging, prod (local: optional) | 64 MB |
| Supabase self-host stack | vendored `supabase/docker` at a pinned commit: `supabase/postgres:17.6.1.136`, `gotrue:v2.196.0`, `postgrest:v14.17`, `realtime:v2.134.10`, `storage-api:v1.74.0`, `edge-runtime:v1.76.2`, `supavisor:2.9.12`, `envoy:v1.39.1`, `postgres-meta:v0.99.0`, `imgproxy:v3.31.4`, `studio:2026.09.07` [V, compose file] | Apache-2.0 / MIT [V, research 03] | Database, Auth, REST, Realtime, Storage, Edge Functions | staging, prod | Full: ≈ 2.8 GB (Postgres 1.0, Realtime 0.4, Storage 0.2, edge-runtime 0.3, Supavisor 0.3, Studio 0.3, the rest 0.3). Lean (§5.4.4): ≈ 2.0 GB (no Supavisor, Studio only on demand, Postgres ≈ 0.8 with `shared_buffers = 256MB`) [I, measure in the first staging step] |
| Supabase CLI local stack | `supabase` CLI, version pinned in `package.json` | MIT | Local database, Auth and Functions for development and CI | local, CI | ≈ 2.5 GB [I] |
| Keycloak | `quay.io/keycloak/keycloak:26.8.3` [V] (*Amended Thu 22 Oct 2026 (B07):* 26.7.4 → 26.8.1, the newest patch at least 7 days old at B07, by digest in `images.lock`; *amended Wed 2 Dec 2026 (deps):* 26.8.1 → 26.8.2, the November security release (33 CVEs, released 5 Nov 2026), by digest in `images.lock`; decisions log; *amended Thu 24 Dec 2026 (deps G-Q):* 26.8.2 → 26.8.3, the newest patch at least 7 days old, by digest in `images.lock`) | Apache-2.0 [V] | Mock of USJ Entra (realm `usj-dev`); in staging its data sit in its own `keycloak` database on the stack's PostgreSQL (§8.2; amended Wed 7 Oct 2026, ADD-TECH) | local, CI, staging only | 768 MB (`-Xmx512m`); lean ≈ 512 MB (`-Xmx384m`) [I, measure] |
| OSRM | `ghcr.io/project-osrm/osrm-backend:v26.9.0-debian` [V] (*amended Wed 23 Dec 2026 (B15, ADR 0024):* the plain `v26.9.0` tag does not exist; by digest in `images.lock`, built off the host) | BSD-2-Clause [V] | Routes, detours, distance tables, on the **Lebanon extract only** (Geofabrik `lebanon-latest`, §9.1) | all | 512 MB [I, measure; research 04 budgets ≤ 1 GB] |
| Tiles | `lebanon-<date>.pmtiles` in the OpenMapTiles schema, built with Planetiler from the Geofabrik extract, which covers the whole country and so every USJ campus (`go-pmtiles` v1.31.2 [V] as the XYZ fallback server); the `cousj-light` style (07 §6), now built from OpenFreeMap Liberty, calmed (index S0-21, style D), glyphs and sprites | Apache-2.0 (Planetiler), BSD-3 (go-pmtiles; the Liberty style code), CC BY 4.0 (the Liberty design), ODbL (data), OFL (fonts) | Base map | all (served by Caddy) | 0 (static) |
| GlitchTip | GlitchTip web + worker (all-in-one mode) + its own `postgres:17-alpine` | MIT [V, research 03] | Error tracking (Sentry protocol) | **not deployed** (*amended Fri 18 Dec 2026, ADR 0017: no error-tracking server is run in any environment; the earlier plan was staging's full profile only, then production*) | — (the earlier budget was 512 MB + 192 MB) |
| Uptime Kuma | `louislam/uptime-kuma:2.5.5` [V] | MIT [V] | Uptime, certificate expiry, status page; keeps its own data in an embedded SQLite file (MariaDB is possible since 2.0) [V-2nd, https://linuxiac.com/uptime-kuma-2-0-arrives-with-mariadb-support-modern-ui-refresh/]: monitoring data only, no member data (added Wed 7 Oct 2026, ADD-TECH) | **optional** watchdog VM; the default watchdog is the GitHub Actions probe `uptime-probe` (§14.4) | 256 MB |
| Backup job | `restic` v0.19.1 [V] + `pg_dump`; WAL-G v3.0.9 in production [V] | BSD-2 / Apache-2.0 | Encrypted off-site backups | staging, prod | 256 MB peak (transient) |
| MockWallet | our own small Deno service (extra 6) | Apache-2.0 (ours) | Fictitious partner pages and signed webhooks | local, staging only | 96 MB |
| Test WAF (`waf` profile, from B50a; added Wed 7 Oct 2026, ADD-SEC) | a second build of our Caddy with `coraza-caddy` v2.6.x (OWASP Coraza) and the OWASP Core Rule Set 4.25 LTS [V, https://github.com/corazawaf/coraza-caddy ; https://api.github.com/repos/coreruleset/coreruleset/releases] | Apache-2.0 (coraza-caddy [V]; the CRS [I, confirmed in B50a]) | Stand-in for USJ's WAF on the separate `waf-*` staging hostnames only: the evidence that CoUSJ works behind a WAF (§7.4) | staging (full profile) and CI; **never** production | 0.1–0.3 GB [I, measured in B50a] |
| Mobile app | Expo SDK 57 development/e2e/staging/production builds | MIT (Expo), ours Apache-2.0 | The product | devices | — |
| Admin console | React + Vite + shadcn/ui static build | MIT, ours Apache-2.0 | Moderation, settings, prices, stats | browsers | — |

**Staging RAM, by profile (free options only, student answer 28 Sep 2026; hosting order of 28 Sep: Oracle first; §5.4.4, §5.6.3):**
- **Full profile ≈ 5.3 GB** (everything above), the default. It fits option (a), the Oracle A1's 12 GB (2 OCPU / 12 GB, the whole Always Free A1 allowance [V]; ≈ 6.7 GB left for the monthly OSRM rebuild, page cache and spikes), and option (c), the PC's 8 GB WSL2 allowance (without GlitchTip there, ≈ 4.6 GB). *Amended Fri 18 Dec 2026 (ADR 0017): GlitchTip is not run anywhere, so read every "full profile" figure of this section as its ≈ 4.6 GB without-GlitchTip figure.* On (a) it is also what keeps the A1 out of Oracle's idle rule: ≈ 44 % of the memory in use all day by these budgets, which are ceilings, so the measured figure may be lower (§5.4.6; verifier fix, 28 Sep 2026).
- **Lean profile ≈ 3.4 GB, only if Azure** (option b) (Caddy 0.06, Supabase lean 2.0, Keycloak 0.5, OSRM 0.5, MockWallet 0.1 from X6, backup peak 0.25; no Supavisor, no GlitchTip, Studio only on demand). It fits option (b)'s 4 GB VM with a 2 GB swap file, with little headroom: B16 then measures the peak under the E2E suite, and a measured peak above 3.6 GB means (b) does not fit: retry (a), and use (c) for the demo days [I]. OSRM is counted at its ≈ 0.5 GB estimate, not at B15's 1.5 GB cap (04 §3.1): if B15 measures more than ≈ 0.7 GB, the lean profile does not fit (verifier fix, 28 Sep 2026).
- A 4 GB host cannot run the full profile [I].

### 3.1 Component licence and openness register (added Wed 7 Oct 2026, ADD-TECH)

USJ's addendum says « l'utilisation de technologies et de composants open source est fortement encouragée ». Price alone ("$0", §17) no longer answers that, so this register lists **every component and every external service** with its class, its licence and its way out.
- **Class:** *open source* (an OSI-approved licence, or an open data, style or font licence) · *free proprietary service* (closed, no charge for our use) · *paid* (charged, or free only within a trial or a tier).
- **Ships as:** *deployed* (runs on a server we deliver) · *shipped* (inside the app or console bundle) · *tool-only* (development, build or CI; never shipped or deployed) · *external* (a service we call).
- **Exit status:** *built* (works today) · *documented* (written here or in the DG, not built) · *none: platform-imposed* (no open-source substitute on stock phones or for store distribution) · *not needed* (already open source).
- **Env:** L local, CI, S staging, P production.

TD chapter 15 reproduces this table (09 §9.2). `tools/checks/licences.ts` also fails when a host named in an `.env.example` or in §5.5's egress allowlist has no row here [I]. Licences marked [V] were read on the projects' licence files (Sources); the per-package list of the app and console is the generated licence report (09 §9.3).

| Component or service (version) | Role | Env | Class | Licence (SPDX) | Ships as | Data it sees | Why chosen | Exit path (status) |
|---|---|---|---|---|---|---|---|---|
| **A. Server components** | | | | | | | | |
| PostgreSQL 17 (`supabase/postgres:17.6.1.136`) and its extensions (§3.2) | The only DBMS | L, CI, S, P | open source | PostgreSQL [V]; extensions in §3.2 (PostGIS GPL-2.0-or-later) | deployed | all application data | recommended by the addendum; PostGIS; RLS | any PostgreSQL 17 with §3.2's extensions (documented, untested) |
| GoTrue (`supabase/auth` v2.196.0) | Sign-in, sessions, the auth hooks | L, CI, S, P | open source | MIT [V] | deployed | identity claims (name, e-mail, `tid`, `oid`); sign-in IPs in `auth.audit_log_entries`, 30 days (§14.1) | Supabase's Azure provider, PKCE | not needed |
| PostgREST v14.17 · Realtime v2.134.10 · Storage API v1.74.0 · edge-runtime v1.76.2 | REST, Realtime, files, Edge Functions | L, CI, S, P | open source | MIT · Apache-2.0 · Apache-2.0 · MIT [V] | deployed | app data within RLS; live positions pass through Realtime and are never stored (§2) | one self-hostable stack (AR-1) | not needed |
| Supavisor 2.9.12 · Envoy v1.39.1 · postgres-meta v0.99.0 · Studio 2026.09.07 · imgproxy v3.31.4 | Pooler, API gateway, admin tooling, image resizing | S, P (Studio on 127.0.0.1 only) | open source | Apache-2.0 for all five [V] | deployed | requests in transit; Studio sees everything (SSH tunnel only) | upstream's compose | not needed |
| Caddy 2.11.4 + `caddy-ratelimit` | TLS, routing, static files, rate limits | S, P (L optional) | open source | Apache-2.0 [V, §3] | deployed | every request; logs keep masked IPs only (§7.2) | automatic ACME, short config | not needed |
| Keycloak 26.8.3 (*amended Thu 24 Dec 2026 (deps G-Q):* was 26.8.2; *amended Wed 2 Dec 2026 (deps):* 26.8.1 → 26.8.2) | Mock of USJ Entra | L, CI, S; never P | open source | Apache-2.0 [V, §3] | deployed (staging) | fictitious personas from git; in staging its own `keycloak` database (§8.2) | the open-source stand-in for Entra (the addendum's « authentification locale ») | not needed |
| OSRM v26.9.0 · go-pmtiles v1.31.2 | Routing; XYZ tile fallback server | L, CI, S, P | open source | BSD-2-Clause · BSD-3-Clause [V, §3] | deployed | stop coordinates; no public route, no access log | no third party sees routes (AR-6) | not needed |
| GlitchTip + its `postgres:17-alpine` | Error tracking | none (*amended Fri 18 Dec 2026, ADR 0017: not run; was S, full profile only, and P*) | open source | MIT · PostgreSQL [V, §3] | **not deployed** | none (§14.3) | not applicable | not applicable (OQ-4 is dropped) |
| Uptime Kuma 2.5.5 (optional) | Watchdog with status page | optional VM | open source | MIT [V, §3] | deployed if used | probe results; its own embedded SQLite file | finer intervals than the probe | the GitHub probe `uptime-probe` is the default (built) |
| restic v0.19.1 · WAL-G v3.0.9 | Encrypted backups | S, P | open source | BSD-2-Clause · Apache-2.0 [V, §3] | deployed | encrypted dumps | client-side encryption | not needed |
| Test WAF: `coraza-caddy` v2.6.x + OWASP CRS 4.25 LTS (`waf` profile, from B50a) | Stand-in for USJ's WAF on the `waf-*` staging hostnames (§7.4) | S (full profile), CI; never P | open source | Apache-2.0 (coraza-caddy [V]); CRS Apache-2.0 [I, confirmed in B50a] | deployed (staging only) | requests through the `waf-*` names; its log keeps no headers or bodies (08 §16.6) | e-mail 2's default: compatibility shown with an open-source WAF | not needed |
| Our code: app, console, Edge Functions, MockWallet, scripts | The product | all | open source | Apache-2.0 (LICENSE and NOTICE, B01) | deployed and shipped | as designed (08 §20.4) | the brief: complete source handed to USJ | — |
| **B. Libraries shipped in the app or console** | | | | | | | | |
| Expo SDK 57 · React Native · React | App runtime; console UI | devices, browsers | open source | MIT [V] | shipped | the screens' data | one codebase for Android and iOS | not needed |
| `@maplibre/maplibre-react-native` 11.4.0 on MapLibre Native | Map rendering | devices | open source | MIT · BSD-2-Clause [V] | shipped | the map view; tiles from our host only (AC-ARCH-9) | no Google key or billing (05 §1.3) | not needed |
| supabase-js, TanStack Query, zod, i18next, `@gorhom/bottom-sheet`; Vite, shadcn/ui (console) | Client plumbing | devices, browsers | open source | MIT | shipped | app data | — | not needed |
| `@sentry/react-native` 8.x, `@sentry/react` | Error-reporting SDKs | devices, browsers | open source | MIT [V] | **not shipped** (*amended Fri 18 Dec 2026, ADR 0017: no error-reporting SDK is in the app or the console*) | none: no error event is sent anywhere (§14.3) | not applicable | not applicable |
| **C. Map data, style, fonts and icons** | | | | | | | | |
| OpenStreetMap data (Geofabrik `lebanon-latest`) | Tiles and the routing graph | all | open source (open data) | ODbL-1.0 | deployed (inside the tiles and the graph) | — | open map data of all Lebanon | not needed; the attribution is always shown (§9.3) |
| OpenMapTiles schema; OSM Liberty style, calmed (style D) | Base map | all | open source | BSD-3-Clause (code) · CC-BY-4.0 (design) | shipped (style) | — | a calm style on our own tiles (S0-21) | not needed; credited in M66b |
| Noto Sans (map glyphs); Inter (brand moments only) | Fonts | all | open source | OFL-1.1 | shipped | — | app text uses the system fonts (S0-40) | not needed |
| Icons and sprites: MDI, Maki, OpenFreeMap sprites | UI and map icons | all | open source | Apache-2.0 · CC0-1.0 · MIT (07 §6.1) | shipped | — | — | not needed |
| Planetiler | Builds the `.pmtiles` file | the PC or CI | open source | Apache-2.0 [V] | tool-only | OSM data | one command, no server | not needed |
| **D. External services** | | | | | | | | |
| Microsoft Entra ID: USJ's tenant (P); our own test directory (S) | Identity provider | S, P | free proprietary service (USJ's Microsoft 365; Entra ID Free for ours) | proprietary | external | names, e-mail, `tid`, `oid`, sign-in events at Microsoft | **mandated** by the brief (F1, S1) and the addendum (ADD-AUTH) | none: mandated; Keycloak is the open-source stand-in outside production (built) |
| USJ's WAF (product unknown; F5 BIG-IP inferred, not confirmed) | Perimeter protection in front of production (§7.4) | P | paid (USJ's existing product) [I] | proprietary [I] | external | all traffic after TLS (08 §20.6 if it is a cloud service) | the addendum (ADD-SEC) | not ours to replace; the integration sheet keeps CoUSJ portable to any WAF (documented, §7.4) |
| Expo push service (`exp.host`) | Push relay to FCM and APNs | S, P | free proprietary service | proprietary | external | push token, generic text (a title for the kind, plus the trip's day and time and the sender's side; amended Thu 24 Dec 2026, B34), `{type, id, url?}` (§10.1; amended Tue 1 Dec 2026, B25: it said `{type, id}`) | one free API for both platforms | `DirectFcmApnsProvider` behind `PushProvider` (documented, not built, §10.1); the in-app inbox works without push (built) |
| Firebase Cloud Messaging (Google) | Push delivery on Android | S, P | free proprietary service | proprietary | external | token and the generic payload | **platform-imposed** on stock Android | none: platform-imposed; the inbox (built) |
| Apple Push Notification service | Push delivery on iOS | P (and AT-2) | free with the paid Apple program | proprietary | external | token and the generic payload | **platform-imposed** on iOS | none: platform-imposed; the inbox (built) |
| EAS Build (Expo), Free plan | Backup iOS simulator builds, Android preview APKs; holds the non-prod FCM V1 key (§10.3) | CI | free proprietary service | proprietary | tool-only | source code; the non-prod FCM key | free cloud builds | Android: local Gradle (built, the default lane); iOS: Xcode on any Mac (documented, §16, DG chapter 08) |
| Codemagic, personal free tier | Primary iOS simulator lane | CI | free proprietary service | proprietary | tool-only | source code; fictitious staging data in E2E | no Mac available (AR-9) | EAS, GitHub `macos-26` or any Mac (documented); macOS and Xcode are platform-imposed by Apple (§16) |
| GitHub (repo, Actions, Dependabot, `uptime-probe`) | Code hosting and CI | CI | free proprietary service (Student Pack) | proprietary | tool-only | source code, CI logs, fictitious data | free private repo and minutes | the full history as a `git bundle` (built, B114); the workflows could run on a USJ-hosted forge (Gitea, GitLab CE) after porting [I] (documented, untested) |
| Oracle Cloud Always Free (a); Azure for Students (b, also the backup blobs) | Staging host; off-site backups | S | free proprietary service | proprietary | external (host) | fictitious data only; backups restic-encrypted | $0 hosting (AR-2, AR-3) | any Ubuntu VM or the PC, same compose (built); any restic backend (documented) |
| Tailscale Funnel (c); Cloudflare Quick Tunnel (last resort) | Public name for the PC demo host | S (demo days) | free proprietary service | client BSD-3-Clause [V]; coordination server closed [V]; Cloudflare's relay closed [I] | external | Funnel: encrypted traffic only (TLS ends on the PC); Quick Tunnel: TLS ends at Cloudflare [I] | a stable free name, no domain (§5.6.3) | frp (Apache-2.0 [V]) with its server on the option (a) VM, or a LAN-only demo (documented, §5.6.3) |
| DuckDNS | Free staging hostname | S | free proprietary service [I] | proprietary [I] | external | the host's public IP | no bought domain (OQ-ST-01) | `sslip.io` (Apache-2.0 [V]) (documented, §7.1) |
| Let's Encrypt (ACME, through Caddy) | TLS certificates | S, P | free service (non-profit CA) | — | external | hostnames | automatic renewal | STI's HARICA certificates (documented, DG chapter 04) |
| OpenFreeMap public instance | Emergency tile fallback, off by default (`map.tiles_source`) | S (demo only) | open source, free public service, no SLA | MIT [V-2nd, AR-6] | external | the viewer's IP and map area | same schema as our tiles | our own tiles are the default (built) |
| Geofabrik download server | Monthly OSM extract | S, P | free service | data ODbL-1.0 | external | none (a download) | — | any OSM extract [I] |
| Mapbox Directions `driving-traffic` (X2, optional) | Traffic-aware ETAs at key moments | S after S-TRF-1; P stays `none` until STI decides | paid (a card-free trial of 10,000 requests a month, paid beyond) | proprietary | external | stop coordinates rounded to 3 decimals, no user ID, never stored (§9.2) | the one card-free option that may have Lebanese traffic (04 §3.6.1) | OSRM × time-of-day factors (built, always computed); `traffic.provider = 'none'` is the default |
| IPT fuel page, BDL rate (X3) | Fuel and exchange prices | S, P | public web pages | — | external | nothing personal | official sources | manual entry in the console (built with X3) |
| Licensed wallet partner (X6) | Real money | P only | paid (USJ's contract) | proprietary | external | opaque references and amounts | BDL rules: only a licensed issuer holds funds | MockWallet in TEST MODE for the competition (built) |
| Apple Developer Program; Google Play | Store distribution | P | paid (USJ, at go-live) | proprietary | external | store listings and builds | **platform-imposed** for store distribution | none: platform-imposed; APK sideloading for the competition |
| **E. Development and CI tools (never shipped, never deployed)** | | | | | | | | |
| The security pipeline of 08 §18.1 (Semgrep CE, gitleaks, osv-scanner, zizmor, Trivy, ZAP, MobSF, testssl.sh, CycloneDX, OpenSSF Scorecard), k6, Maestro, pgTAP | Scans, tests, load test | L, CI | open source | as 08 §18.1 (copyleft, tool-only: Semgrep CE LGPL-2.1, MobSF GPL-3.0, testssl.sh GPL-2.0, k6 AGPL-3.0); Maestro Apache-2.0 [V]; pgTAP PostgreSQL-style BSD [V-2nd] | tool-only | source code; staging with fictitious data | free, self-run | not needed |
| Supabase CLI, pnpm, Node 24, Marp | Local stack, packages, deck | L, CI | open source | MIT | tool-only | — | — | not needed |
| `@sentry/cli` (a dependency of `@sentry/react-native`) | **Not used** (*amended Fri 18 Dec 2026, ADR 0017: no GlitchTip, no source-map upload*). It uploaded source maps to our GlitchTip | CI | source-available, not OSI | FSL-1.1-MIT [V]: each release becomes MIT two years after it is published | tool-only (a build-time binary, not in the JS bundle) | source maps | GlitchTip's upload path (§14.3) | the first entry of `security/licence-exceptions.yaml` (09 A3); the upload can be switched off, stack traces then stay minified [I] |
| Docker Engine (default); Docker Desktop (the student's PC only) | Containers | L, S, P | Engine: open source; Desktop: proprietary, free for education and small businesses, paid for professional use in larger organisations [V, https://docs.docker.com/subscription/desktop-license/] | Apache-2.0 (Moby) [I]; proprietary | tool-only | — | — | the IG's default for USJ machines is Docker Engine in WSL2 (documented, IG chapter 01) |

### 3.2 PostgreSQL requirements (added Wed 7 Oct 2026, ADD-TECH)

The addendum says « Pour la base de données, PostgreSQL est recommandé ». **PostgreSQL 17 is the only database management system of CoUSJ**, in every environment: the Supabase CLI stack (local, CI), the compose stack (staging, production) and Plan B (§5.6.4). Everything the solution stores lives there: the tables of 02, Auth (`auth`), Storage metadata (`storage`), Realtime authorisation, the pg_cron jobs, the notification outbox, the rate-limit counters, the route cache, the traffic-usage log and the wallet ledger. The design names no Redis, Valkey, MySQL, MongoDB, Elasticsearch, Kafka or RabbitMQ. Keycloak keeps its staging data in its own PostgreSQL database (§8.2). TD chapter 04 and DG chapter 01 reuse this section.

**Exceptions (none in production):** Keycloak keeps `dev-file` in local and CI runs (a throwaway file inside a test container); the optional Uptime Kuma keeps monitoring data in its embedded SQLite file (§3); the phones keep a client cache (`AsyncStorage`, `expo-secure-store`), which is not a DBMS.

| Item | Requirement | Licence | Notes |
|---|---|---|---|
| Server | PostgreSQL 17; the supported image is `supabase/postgres:17.6.1.136`, pinned by digest in `images.lock` (*amended Sun 18 Oct 2026, B03a: `17.11.0.002`, the image the pinned Supabase CLI 2.119.0 runs; `stack-parity` keeps the CLI and `images.lock` equal; amended Wed 2 Dec 2026, deps: `17.12.0.002`, the image the pinned Supabase CLI 3.4.0 runs, for PostgreSQL 17.12's security fixes*) | PostgreSQL [V] | the image ships every extension below [V, Sources] |
| `postgis` | required, schema `extensions` (02 §13.2) | GPL-2.0-or-later [V] | server-side, unmodified, used through SQL; never linked into our code |
| `btree_gist`, `pg_trgm`, `unaccent`, `pg_stat_statements` | required | PostgreSQL (contrib) | `pg_stat_statements` for slow queries (§14.1) |
| `pg_cron` | required, schema `cron` | PostgreSQL [V] | the scheduled jobs (03 §6) |
| `pg_net` | required | Apache-2.0 [V] | wakes `notify-dispatch` (§10.1) |
| `supabase_vault` | required | Apache-2.0, with bundled BSD-style parts [V] | the ban and chain keys (08 §13.3) |
| `pgtap` | tests only (`supabase test db`) | PostgreSQL-style BSD [V-2nd] | never installed in production |
| Roles and schemas | the roles and schemas that upstream's image and the vendored `supabase/docker` init scripts create (for example `authenticator`, `anon`, `authenticated`, `service_role`, `supabase_auth_admin`, `supabase_storage_admin`), plus ours (`private`, `svc`; 02 §13.2) | — | the exact list is read from the vendored init scripts at B16 and written into TD chapter 04 [I] |
| Settings | The Postgres log settings of §14.1: `log_parameter_max_length = 0`, `log_parameter_max_length_on_error = 0` and `auto_explain.log_parameter_max_length = 0` and `auto_explain.log_min_duration = -1`, `log_min_duration_statement = 1000`, `log_statement = 'ddl'` (the image's own value) and `log_min_messages = log` for the `postgres` database; the GUCs `app.env`, `app.auth_allowed_*`, `app.staff_mfa_required` (§21) | — | set by `deploy.sh`; the parameter limits and `log_min_duration_statement` are `-c` flags of the `db` command in `docker-compose.cousj.yml`, and `log_min_messages` is raised to `log` by `deploy.sh` (`alter database postgres set`) after the init (*amended Fri 18 Dec 2026, B17: a compose flag holds from the first start, before any deploy step runs; `compose-guard` and `smoke.sh` check them. Amended Fri 18 Dec 2026, B16a: the db command keeps upstream's `log_min_messages = fatal`, because the image's init scripts run as `postgres` with the database password in `ALTER USER ... PASSWORD`, which `log_statement = ddl` would write at any lower level; `auto_explain`, which the image preloads with a 10 s threshold, prints bind values on its own setting and inline in a plan's filter, so it is switched off; the image sets `log_statement = none` for `supabase_admin`, `supabase_auth_admin` and `supabase_storage_admin`, and these stay. A password in DDL run as `postgres` after the init is logged, so a migration never holds one; the two blocks of `deploy.sh` that hold a secret in their SQL switch slow-statement logging off for their session, since `log_statement = none` does not stop it; a slow query sent as plain text (psql, Studio) logs its literals, while PostgREST, GoTrue and Realtime send bind values; Realtime's `postgres_changes`, unused, would add decoding lines at `log`*) |

**An STI-managed PostgreSQL (asked in e-mail 2, question 5; index OQ-EB-47; OQ-9).** Until STI answers, the working assumption is e-mail 2's default: **a dedicated PostgreSQL 17, shipped inside the solution's Docker environment** (the `db` service; VM-B in the campus-wide layout, §5.5). An external or STI-managed PostgreSQL 17 cluster is possible only if it offers every extension above and lets the deployment create the Supabase roles and schemas; it is untested, and becomes an answer-triggered step (AT-5) if STI asks.

---

## 4. Communication matrix (who talks to whom)

Every row that crosses a network is TLS. "Docker net" means a private bridge network on one host.

| # | From → To | Protocol / port | Authentication | Data | Notes |
|---|---|---|---|---|---|
| 1 | App (system browser) → IdP authorize endpoint | HTTPS 443 | User credentials, MFA per IdP policy | Sign-in only | `ASWebAuthenticationSession` / Custom Tabs, never a WebView (RFC 8252) |
| 2 | GoTrue → IdP token endpoint | HTTPS 443 (outbound) | Confidential client ID + secret | Authorization code → ID token | Entra's secret lives only in the host `.env` |
| 3 | App → `api.*` (Caddy → Envoy → services) | HTTPS / WSS 443 | Publishable key (`apikey` header) + user JWT (ES256) | All app data | PKCE session in `expo-secure-store`; JWT lifetime 3,600 s [V, `.env.example`] |
| 3' | Console browser → `console.*`, `api.*` | HTTPS / WSS 443 | Same Auth; role from `user_roles` | Moderation, settings | Session in memory only; only the PKCE code verifier touches `sessionStorage` (section 06 §4.3); strict CSP |
| 4 | App → `tiles.*` | HTTPS 443, HTTP Range | None (public map data) | Tile bytes | Long cache headers; no cookies |
| 5 | *(Removed Fri 18 Dec 2026: no error-tracking server is run, ADR 0017. The number stays free so the others keep theirs.)* | | | | |
| 6 | Edge Function `notify-dispatch` → Expo Push `exp.host` | HTTPS 443 (outbound) | Expo access token (enhanced push security) [V] | Push token, generic title and body, `{type, id, url?}` (§10.1; amended Tue 1 Dec 2026, B25: it said `{type, id}`) | Batches of ≤ 100 [V] |
| 7 | Edge Functions `trip-quote` / `eta-live` (first call of a session only) → Mapbox Directions `driving-traffic` | HTTPS 443 (outbound) | access token | Stop coordinates rounded to 3 dp, never a live position (critic pass: no periodic live call), no user ID; the result is never stored | Extra 2 only, and only when `traffic.provider = 'mapbox'`; budget-guarded (§9.2, section 04 §3.6) |
| 8 | Edge Function `fuel-price-fetch` → IPT page, BDL XLS | HTTPS 443 (outbound) | None; identifying User-Agent | Public prices | Extra 3 only; hourly 07:00–22:00 Beirut (research 11 §1.4) |
| 9 | Edge Functions ↔ MockWallet (later: licensed partner) | HTTPS (staging: Docker net) | HMAC-signed webhooks + idempotency keys | Opaque references, amounts | Extra 6 only |
| 10 | Backup job → off-site repository | HTTPS 443 (outbound) | Storage account key; restic encryption | Encrypted dumps | §13 |
| 11 | App → Waze / Google Maps apps, or any Android map app through the standard `geo:` intent (04 §4.4; added Wed 7 Oct 2026, ADD-TECH) | On-device intent / universal link | — | The stops of this trip; from **See live traffic** (Mon 28 Dec 2026, only while `features.live_traffic` is on) the campus point only | A user action; stated in the privacy notice (the button's line before it is switched on) |
| 12 | Expo Push → FCM / APNs → device | Vendor-managed TLS | Vendor credentials held in EAS | Push payload | §10 |
| 13 | Watchdog probe (GitHub Actions `uptime-probe`; Uptime Kuma if the optional VM exists) → every public hostname | HTTPS 443 | Health token header for `ops-health` | Status only | Outside view from a second provider |
| 14 | GitHub Actions → staging host | SSH 22 (key only) | Deploy key restricted to one command | Release artifacts, migrations | Manual approval in the `staging` GitHub Environment (§5.4.5) |
| 15 | PostgREST, GoTrue, Realtime, Storage, Supavisor → Postgres | TCP 5432 (Docker net) | Role passwords from `.env` | All | Never published on the host |
| 16 | Postgres (`pg_net`) → Edge Functions | HTTP (Docker net) | `x-internal-auth` header `v1:<unix seconds>:<hex HMAC-SHA256(secret, name ':' seconds)>`, the secret and the address read from Vault (*amended Fri 13 Nov 2026, B13a: was the secret itself in `x-internal-secret`; PUBLIC can read `net.http_request_queue` on the Supabase image, whose owner is the platform's role, so a queued header must not be the secret*; *amended Fri 13 Nov 2026, B13b: a function accepts the header only for its own name, from 60 s after the stamp to 5 s before it, comparing the MAC in constant time (WebCrypto's HMAC verify), and refuses every call without a secret of 32+ characters; a replay inside the window is accepted, since the wake carries no data and its effect, a claim of due rows or a receipts read, is idempotent, and two real wakes in the same second carry the same header*) | Outbox wake-up, job triggers | Internal only |
| 17 | Edge Functions → OSRM | HTTP :5000 (Docker net) | None (network isolation) | Coordinates | OSRM is never reachable from outside; its access log is off |
| 18 | Edge Functions → PostgREST (`svc` schema) | HTTP via Envoy (Docker net) | Secret key (`SUPABASE_SECRET_KEY`) | Route quotes, outbox claims | Service RPCs only (section 03 §1.1) |
| 19 | USJ's WAF / ADC → Caddy (production, if STI puts CoUSJ behind it; added Wed 7 Oct 2026, ADD-SEC) | HTTPS 443 re-encrypted, or HTTP on an isolated network (STI's choice) | None (network position); Caddy trusts only `TRUSTED_PROXY_CIDRS` | All public traffic, with `X-Forwarded-For` | §7.4; the test WAF of the `waf` profile plays this role on the `waf-*` staging hostnames |

---

## 5. Environments

### 5.1 Overview

| | `local` | `ci` | `staging` | `production` |
|---|---|---|---|---|
| Purpose | Daily development on the student's PC | Every PR and nightly checks | Shared test, jury demo, E2E target | USJ's real service after adoption |
| Where | Windows 11 + WSL2 + Docker | GitHub-hosted Ubuntu runners (ephemeral) | One free host (§5.6.3 order, Oracle first): (a) an Oracle Cloud Always Free A1, full profile, 24/7; (b) only if (a) fails, an Azure for Students VM, lean profile, on the 07:00–23:00 timer; (c) the student's PC behind Tailscale Funnel, the demo backup. EU region for (a) and (b) | USJ infrastructure, Lebanon (STI decides; §5.5) |
| Supabase | CLI local stack (`supabase start`) | CLI local stack | Self-host compose (vendored, pinned) | Same self-host compose |
| Identity | Keycloak `usj-dev` | Keycloak `usj-dev` | Keycloak `usj-dev` **and** our Entra test directory | USJ Entra only |
| Data | Deterministic fictitious seed | Seed + test fixtures | Fictitious seed (≈ 40 users, ≈ 60 trips) + demo reset | Real members only |
| Wallet | MockWallet | MockWallet | MockWallet, « MODE TEST » banner | Licensed partner, or off (kill switch) |
| TLS | Loopback/LAN exception (§5.2.4) | Loopback only | ACME certificates (Let's Encrypt) on the free hostname (§7.1); on the PC, the tunnel's certificate | STI's certificates (HARICA) or ACME |
| Push | FCM via the non-prod Firebase project | None (mocked `PushProvider`) | FCM via the non-prod Firebase project | USJ-owned Firebase + Apple accounts |
| Backups | None (reseed) | None | Nightly, encrypted, off-site | Continuous WAL + nightly, off-site |
| Error tracking | None | None | None: no error-tracking server is run (ADR 0017; *amended Fri 18 Dec 2026*) | None (ADR 0017) |
| Lives until | — | — | At least Sun 28 Feb 2027 (after judging), on whichever free option still runs (§5.6.3) | Adoption onwards |

**Promotion path:** feature branch → PR (CI green: lint, types, unit, pgTAP, integration, security scans) → **the student merges** → the student approves the manual `deploy-staging` run → nightly Android E2E and weekly iOS simulator lane against staging → release tag `vX.Y.Z` → the production deployment is **USJ's own act**, following the deployment guide. Claude never merges, never pushes to `main`, and never starts a deployment. *Amended since 9 Dec 2026: Claude merges every PR itself under `CLAUDE.md` step 10.*

### 5.2 Local development (Windows 11 + WSL2 + Docker)

#### 5.2.1 Toolchain (pinned in `docs/ig/prerequisites.md` and checked by `scripts/doctor.ts`)
| Tool | Version | Note |
|---|---|---|
| WSL2 + Ubuntu 24.04 | current | Docker's backend. **The repo lives at `C:\dev\cousj`** (decided by the critic pass, aligned with 09 §2.1 and B01; the Desktop folder sits inside a git repository rooted at the user profile). Windows-mounted paths can make Docker bind mounts slow [I], so B03 measures: if `supabase db reset` takes more than 90 s or an Edge Function reload more than 5 s, the repo moves to `~/dev/cousj` in WSL in one recorded ADR step, same remote. *Measured Fri 13 Nov 2026 (B13b): an Edge Function reload under `supabase functions serve` (an edit to the new code answering) took 2.9 to 3.1 s over five edits (max 3,051 ms), under 5 s: the repo stays at `C:\dev\cousj`* |
| Docker | Docker Desktop (WSL2 backend) for the student; Docker Engine inside WSL2 is the documented alternative | Docker Desktop is free for personal and education use [I]; STI uses Docker Engine on Linux |
| Node | 24 LTS; `pnpm` via Corepack | |
| Supabase CLI | pinned | `supabase start`, `supabase test db`, `supabase db reset` |
| JDK 17, Android SDK (platform 36, emulator images API 26, API 34 and API 36 with Google Play) | | API 26 (Android 8.0) is the app's `minSdkVersion` (section 05 §1.2; Expo SDK 57's own floor is API 24 [V, research 04]); API 34 is the daily emulator (section 09 §4.9) |
| EAS CLI, Maestro, gitleaks, scrcpy | pinned | |

`%UserProfile%\.wslconfig`: `memory=8GB`, `processors=4`, `swap=4GB`. On a 16 GB PC this leaves room for the Android emulator on the Windows side [I].

#### 5.2.2 What runs locally
- **Supabase CLI stack**, project id `cousj`, started with `supabase start -x vector,logflare` (the `-x` flag excludes services; imgproxy stays because extra 1 resizes avatars through it).
- **Sidecar compose** `infra/compose/docker-compose.dev.yml` with Keycloak, OSRM, a Caddy file server for tiles and, from extra 6, MockWallet. It joins the CLI's Docker network, `supabase_network_cousj`, declared as an `external` network, so Edge Functions reach `http://osrm:5000` by name.
- **Metro** (Expo dev server) on the Windows side, or inside WSL with `--tunnel` off and `adb reverse`.

| Service | Port on the host | Local URL |
|---|---|---|
| Supabase API (via the CLI gateway) | 54321 | `http://api.<LAN>.sslip.io:54321` |
| Postgres | 54322 | `postgresql://postgres:…@127.0.0.1:54322/postgres` |
| Studio | 54323 | `http://127.0.0.1:54323` (never on the LAN) |
| Keycloak | 8080 | `http://idp.<LAN>.sslip.io:8080/realms/usj-dev` |
| OSRM | none (Docker network only) | `http://osrm:5000` from Functions |
| Tiles (Caddy file server) | 8088 | `http://tiles.<LAN>.sslip.io:8088/style.json` |
| MockWallet (extra 6) | 8089 | `http://pay.<LAN>.sslip.io:8089` |
| Metro | 8081 | — |

`<LAN>` is the PC's LAN address with dashes (for example `192-168-1-20`), and `scripts/lan-host.sh` prints it.

#### 5.2.3 The single-issuer rule (execution trap F4)
The phone's browser, GoTrue inside Docker and Keycloak must all see **the same issuer URL**, or GoTrue rejects the token. `idp.<LAN>.sslip.io` resolves to the PC's LAN IP from the phone, from the emulator and from containers alike, so one issuer works everywhere.
- Keycloak: `KC_HOSTNAME=http://idp.<LAN>.sslip.io:8080`.
- Supabase CLI `config.toml`: `[auth.external.keycloak] url = "env(KEYCLOAK_ISSUER_URL)"`.
- Fallback if the router blocks DNS answers with private IPs (DNS-rebinding protection) [I]: USB `adb reverse` for ports 54321, 8080 and 8088, hostnames `*.127-0-0-1.sslip.io`, plus `extra_hosts: ["idp.127-0-0-1.sslip.io:host-gateway"]` on the auth container. Documented in IG §1 together with the DHCP-reservation tip.

#### 5.2.4 TLS locally: a documented, build-limited exception
Local traffic stays on the PC and the LAN, carries fictitious data only, and uses plain HTTP to keep the loop simple.
- The `development` build profile (`APP_ENV=development`) adds a cleartext exception **only for the `sslip.io` domain**: an Android `network_security_config` domain-config and an iOS `NSExceptionDomains` entry, both added by the config plugin `plugins/with-dev-cleartext.ts`. *Amended Sun 18 Oct 2026 (S0-157, B04b):* the development exception also covers the bundler on the developer's own machine (`localhost`, `127.0.0.1`, and `10.0.2.2` from the Android emulator), which serves a development build its code; `NSAllowsArbitraryLoads` is off in every profile. The plugin runs in every profile: outside development it removes what Expo's iOS template allows (`NSAllowsArbitraryLoads` on and a `localhost` exception, found by `cleartext-guard` in B04b).
- **CI check `cleartext-guard`:** it evaluates `app.config.ts` with `APP_ENV=staging` and `APP_ENV=production` and fails if any cleartext exception, `usesCleartextTraffic`, or `NSAllowsArbitraryLoads` appears. Release builds therefore enforce TLS everywhere.
- Optional, for the security pass: `local-tls` mode, with Caddy `tls internal` and its root CA installed on the emulator (debug builds trust user CAs through `debug-overrides`).

#### 5.2.5 Commands (root `package.json`)
| Command | Does |
|---|---|
| `pnpm dev:up` / `pnpm dev:down` | `supabase start -x …` + the sidecar compose; waits for health |
| `pnpm dev:doctor` | Checks tool versions, `.wslconfig`, ports, the LAN hostname and the issuer (§5.2.3) |
| `pnpm db:reset` | `supabase db reset` + the fictitious seed |
| `pnpm db:test` | `supabase test db` (pgTAP), with no scheduled job starting |
| `pnpm osrm:build` / `pnpm tiles:build` | §9 builds (downloads, then preprocesses) |
| `pnpm env:check` | §6.5 name-only checks |
| `pnpm mobile:dev` | `APP_ENV=development expo start --dev-client` |

### 5.3 CI (ephemeral)

| Job (trigger) | What runs | Minutes (estimate) |
|---|---|---|
| `pr-checks` (every PR) | lint, types, unit; `supabase start` + migrations + **pgTAP** (RLS matrix); integration tests against Keycloak personas; gitleaks, Semgrep, osv-scanner; `env:check`, `cleartext-guard`, `stack-parity` (§6.5) | ≈ 10 × 60 PRs ≈ 600 a month |
| `nightly-android-e2e` (nightly if `main` changed) | Android emulator (KVM) → Maestro → **staging** | ≈ 25 × 20 ≈ 500 a month |
| `compose-smoke` (weekly + before each release tag) | Boots the **production compose** with `APP_ENV=ci` on the runner (7 GB RAM [I]), applies migrations, runs a smoke script (sign-in with a Keycloak persona, publish, request, accept, chat message) and `restore-drill` against the latest staging-shaped dump | ≈ 20 × 5 ≈ 100 a month |
| `ios-sim` (weekly + before each gate, on Codemagic) | §16 | ≈ 35 × 5 ≈ 175 of 250 Codemagic minutes |
| `deploy-staging` (manual) | §5.4.5 | ≈ 5 × 20 ≈ 100 a month |

- **Note as built (Thu 24 Dec 2026, B17):** `compose-smoke` has its own workflow and runs under `APP_ENV=staging`, since `preflight.sh` accepts no `ci`; the persona flow and the restore drill are not built yet (09 §5.4).

Linux total ≈ 1,300 minutes a month. That fits both GitHub Free (2,000) and Pro (3,000, free through the Student Pack) [V]. OSRM in CI uses the processed Lebanon graph from `actions/cache`, keyed by the PBF date, so it is not rebuilt on every run.

### 5.4 Staging

#### 5.4.1 Host (free options only: the student's answer of Mon 28 Sep 2026; hosting order of 28 Sep: Oracle first)
No paid server and no bought domain; everything stays $0. Staging runs on the first of these options that works, tried in this order (the letters follow the order since the hosting order of 28 Sep); §5.6.3 compares them and says how each keeps the Keycloak issuer stable.
- **Note as built (Tue 15 Dec 2026, B16a, ADR 0017):** staging runs on **(d) a Google Cloud free-trial VM**, chosen by the student on Mon 14 Dec 2026 while the Oracle sign-up is pending: one `e2-standard-2` (x86_64, 2 vCPU / 8 GB) in `europe-west1-b`, Ubuntu 24.04, a 50 GB disk, inbound 80 and 443 (and 22, keys only), named `cousj-staging.duckdns.org`; the full profile without GlitchTip; about US$59 a month drawn from the US$300 trial credit, **$0 billed**; never upgraded; until Sun 28 Feb 2027 unless Oracle works by then (then a restore and one DNS update). Options (a) to (c) below stay the design for a later move.
- **(a) Oracle Cloud Always Free (the default):** one **Ampere A1** instance (ARM64, shape `VM.Standard.A1.Flex`, **2 OCPU / 12 GB**: the whole Always Free A1 allowance of 1,500 OCPU hours and 9,000 GB hours a month [V]) with the **full profile**, **24/7**: no timer, no trimmed profile, $0. Oracle **checks a card at sign-up but does not charge it** unless the account is upgraded [V]; a card check can show a temporary authorisation hold that the bank removes [V]. The account is never upgraded, not even to escape the idle rule (§5.4.6). Sign-up and capacity rules [V]:
  - **The home region is chosen once.** It "is not changeable after your tenancy is provisioned", and Always Free compute can be created only in it [V]. So the student picks it with care: an EU region, preferably one with several availability domains, which gives more places to retry [I]. "Another region" is therefore possible only at sign-up, never later.
  - **Capacity can be scarce.** "Out of host capacity" means the home region has no free A1 shape for now: try another availability domain of the home region, or wait and retry; Oracle says new capacity can take several days [V]. The student retries (a) before falling back to (b); a later success moves staging back to (a) with a restore of the latest backup (§13) and one DNS update (§5.6.3) (restore added by the verifier, 28 Sep 2026).
  - **Inside the Always Free limits from day one.** The A1 is created at 2 OCPU / 12 GB at most, with an Always Free image (Ubuntu) and a boot volume inside the 200 GB of Always Free block storage, even while the 30-day trial credit lasts: if more A1 capacity than the Always Free allowance is provisioned when the trial ends, "all existing Ampere A1 instances are disabled and then deleted after 30 days" unless the account is upgraded [V]. The allowance was halved on 15 Jun 2026 (it was 4 OCPU / 24 GB), so guides that say 4 / 24 are out of date [V-2nd]. Forum threads report A1 instances disabled when Oracle began enforcing the new limit on 18 Aug 2026, some said to be inside 2 / 12 already [U: thread titles and a search summary only; the pages would not open on 28 Sep 2026]; such a stop is caught and handled like an idle stop (§5.4.6) (verifier fix, 28 Sep 2026).
  - Idle reclaim, the honest utilisation and the watchdog: §5.4.6. ARM64 images: §5.6.3.
- **(b) Azure for Students, only if (a) fails** (everything in this bullet, the timer and the lean profile included, is designed but used only if Azure hosts staging): one **B2als v2** VM (2 vCPU / 4 GB, US$0.0432 an hour [V]) in an EU region the student subscription allows, a **static public IPv4** (Standard SKU, about US$3.65 a month [V]; a separate resource, so it survives a VM rebuild) and a small Standard SSD disk (price read when it is created [U]). It runs the **lean profile** (§5.4.4) with a 2 GB swap file. Everything is drawn from the US$100 credit: no card is asked [V], and when the credit is used up the subscription is disabled, never billed [V]. The Azure sign-up happens anyway, for the Entra test directory (§8.3) and the backup blobs (§13.1); only the VM waits for (a) to fail.
  - **The credit plan (only if Azure).** 24/7 the VM and its IPv4 cost ≈ US$35 a month, so the credit lasts ≈ 2.8 months; on the timer below ≈ US$25 a month, ≈ 4 months, plus the disk [I, arithmetic from §5.6.1 prices]. The VM therefore runs **07:00–23:00 Beirut** during development: the scheduled workflow `staging-power` (only if Azure) starts and deallocates it, signing in to Azure through GitHub's OIDC federation, so no Azure secret is stored [I, set up when (b) is chosen]. GitHub schedules are UTC, so the window is 05:00–21:00 UTC: 07:00–23:00 Beirut in winter time, 08:00–00:00 until 25 Oct (09 §5.1). Staging jobs then run inside it: the nightly and weekly workflows and `uptime-probe` move to their Azure schedules (09 §5.1), the nightly backup to 20:30 UTC (§13.1), and the monthly OSRM refresh to the day, built off the host (§9.1, 04 §3.1); a merge-triggered lane (`ios-sim`, `e2e-smoke`) started in the off hours finds staging down, and is re-run in the morning or after a manual `staging-power` start. pg_cron jobs resume at start: reminders and expiries are scanned, not pre-scheduled (03 §3.20), and the daily jobs, whose slots all fall in the off hours, run once at start through the catch-up rule of 03 §6 (only if Azure; verifier fix, 28 Sep 2026). From G-FREEZE through the judging it runs 24/7. The student checks the remaining credit weekly (a budget alert where the student subscription allows one [U]); when the forecast ends before Sun 28 Feb 2027, staging moves back to (a) if an A1 can be created by then, else to (c) for the demo days.
- **(c) The student's PC, the demo backup:** the production compose inside WSL2 (the 8 GB allowance of §5.2.1), the full profile without GlitchTip, published through a free tunnel (§7.1). It is up only while the PC is on and online, so it is a demo host, never the nightly E2E target. The local development stack is stopped first (`pnpm dev:down`): the two do not fit in 8 GB together and share ports [I]. `tailscaled` runs inside the WSL2 distro, next to Docker, so the Funnel reaches Caddy on 127.0.0.1 directly [I, checked on the first PC run] (verifier fix, 28 Sep 2026).
- Every option: Ubuntu 24.04 LTS (on the PC, the WSL2 distro), `unattended-upgrades` for security updates, Docker Engine from Docker's apt repository, Compose v2 (needs `include:` support). Fictitious data only, so an EU region raises no Law 81 issue [I].
- Every sign-up is the **student's own action**, with 2FA (APP-CONCEPT §2 Accounts), in the order above: Oracle first, on the USJ address; then Azure for Students with the **personal Microsoft account** of §8.3 (so the test directory is not inside USJ's tenant), verified as a student through the USJ address [V, §5.6.1]; DuckDNS and Tailscale have no password of their own and are signed in through the project GitHub account (a Tailscale sign-in with a USJ Microsoft account could create a tailnet shared by the whole `usj.edu.lb` domain [I]) (verifier fix, 28 Sep 2026).

#### 5.4.2 Layout on the host
```
/opt/cousj/
├─ releases/<git-sha>/         checked-out release (read-only deploy key to the private repo)
├─ current -> releases/<sha>   symlink swapped by deploy.sh
├─ bin -> bin-releases/<sha>   the host scripts (deploy.sh, lib/, dns-update.sh, backup.sh, ...), linked to the
│                              newest release's copy by deploy.sh after its smoke test (B16b); the 5 newest
│                              folders stay for a rollback
├─ .env                        root:root 0600, values only here and in the password manager
├─ data/
│  ├─ db/                      Postgres volume
│  ├─ storage/                 Storage file backend
│  ├─ osrm/<pbf-date>/         processed graph; osrm/current -> <pbf-date>
│  ├─ tiles/                   lebanon.pmtiles, style.json, glyphs/, sprites/
│  └─ caddy/                   certificates, ACME account
└─ backups/                    local staging area; restic pushes it off-site
```

#### 5.4.3 Hardening (checked by `scripts/host-audit.sh`)
| Control | Setting |
|---|---|
| Provider firewall (Oracle security list, or the Azure network security group) | Inbound 22, 80 and 443 only; everything else dropped **before** it reaches the host. Oracle's Ubuntu images also ship host `iptables` rules that let in only SSH, so 80 and 443 must be opened there too, or the ACME HTTP-01 check fails [I, checked in B16; verifier fix, 28 Sep 2026]. On the PC (option c) no inbound port is opened at all: the tunnel dials out |
| SSH | Keys only, no root login, `AllowUsers deploy admin`, `fail2ban` |
| Docker ports | Every `ports:` entry binds `127.0.0.1:` except Caddy's 80/443. **Docker-published ports bypass `ufw`** [I, well-known Docker behaviour], so the audit script fails on any `0.0.0.0` binding |
| Studio, Keycloak admin, Supavisor, Postgres | Reachable only through `ssh -L` tunnels |
| Studio AI assistant | `OPENAI_API_KEY` left empty, so no data leaves for an AI service |
| Time | `chrony`; containers run in UTC; business logic converts to Asia/Beirut itself (section 03 §1.5) |
| Log rotation | Docker `json-file` driver, `max-size=10m`, `max-file=5` (≈ 14 days at staging volume) [I] |
| Load generators | None: the audit fails on a known burner process (`stress-ng`, `lookbusy`) or a mining binary; the host does real work only (§5.4.6, AC-ARCH-16; hosting order of 28 Sep 2026) |

#### 5.4.4 The compose files
- **Note as built (Tue 15 Dec 2026, B16a, ADR 0017):** the `observability` profile and GlitchTip are dropped (no error-tracking server); staging's set is `core,pooler,studio,edge,idp-dev`, with `routing`, `backup`, `mockwallet` and `waf` added by B15, B17, X6 and B50a. The upstream directory is pinned at supabase/supabase `d65dacdb`; `tools/checks/compose-guard.ts` checks the profiles, the digests and the port bindings in `pr-checks`.
- `infra/supabase-docker/`: the vendored upstream `docker/` directory at a pinned commit, with a `VERSION` file and `scripts/supabase-docker-diff.sh` to review upstream changes before any bump. It is never edited in place.
- `infra/compose/docker-compose.yml`: our file. It `include:`s the vendored compose and adds an override (`docker-compose.cousj.yml`) with the GoTrue, Realtime and Postgres settings of §6.2, plus our services, grouped in **profiles**:

| Profile | Services | local | staging | production |
|---|---|---|---|---|
| `core` | Supabase services (minus Studio and Supavisor) | CLI stack instead | ✓ | ✓ |
| `pooler` | Supavisor (127.0.0.1; our override gives it this profile) | CLI stack | full only | ✓ |
| `studio` | Studio (127.0.0.1) | CLI stack | full; lean (only if Azure): started on demand over an SSH tunnel, then stopped | optional (STI's choice) |
| `edge` | Caddy | optional | ✓ | ✓ (or STI's reverse proxy) |
| `routing` | OSRM (Lebanon extract) | ✓ | ✓ | ✓ |
| ~~`observability`~~ | ~~GlitchTip web + worker + DB~~ | — | **dropped** (*amended Fri 18 Dec 2026, ADR 0017: no such profile exists; see the note as built before this table*) | — |
| `backup` | backup job (cron container) | — | ✓ | ✓ |
| `idp-dev` | Keycloak | ✓ | ✓ | **forbidden** |
| `mockwallet` | MockWallet | ✓ (extra 6) | ✓ (extra 6) | **forbidden** unless `WALLET_ALLOW_MOCK=true` |
| `waf` (added Wed 7 Oct 2026, ADD-SEC) | the test WAF (Coraza + OWASP CRS, §7.4) in front of the `waf-*` hostnames only | — | full set only, from B50a | **forbidden** (USJ's own WAF fronts production) |

**Staging profile sets** (Compose's standard `COMPOSE_PROFILES` in the host `.env`; student answer 28 Sep 2026, §3): **full** = `core,pooler,studio,edge,routing,observability,backup,idp-dev` (option a, Oracle, the default); **lean** = `core,edge,routing,backup,idp-dev` (option b, ≈ 3.4 GB, only if Azure); **PC** = full without `observability` (option c); `mockwallet` is added to each from X6. From B50a the full set also carries `waf` (§7.4); the lean and PC sets never do, and when staging is on (b) or (c) the WAF lane runs its HTTP-surface suite and console run on a CI runner with `compose-smoke`'s stack instead, the Android part recorded as not run [I] (amended Wed 7 Oct 2026, ADD-SEC). With `observability` off, the app, console and function builds get an empty GlitchTip DSN, as locally. *Amended Fri 18 Dec 2026 (ADR 0017): `observability` is not a profile any more and no DSN exists at all; read each set above without it, as the note as built in §5.4.4 gives staging's set.*

`scripts/preflight.sh` runs before every `up`. It refuses to start when: `APP_ENV=production` and a forbidden profile is on; any required variable of `.env.example` is empty; a default value from the upstream example is still present (for example `your-super-secret…`); `SITE_URL` or `API_EXTERNAL_URL` is not `https://`; Realtime `private_only` is false (§12); the last backup is older than 26 h (staging and production).

#### 5.4.5 Deployment (`deploy-staging` workflow)
- **Note as built (Tue 15 Dec 2026, B16a, ADR 0017):** `deploy.sh` fetches the release from the public repository by commit (no deploy key) and refuses a commit that is not on `main`; it applies migrations with `psql` into the CLI's own history table instead of `supabase db push`; `preflight.sh` and `smoke.sh` came with B16a. Deploys run after each merge to `main` until the release candidate (the student, Tue 15 Dec 2026); the workflow and its gate are B16b's.
- **Note as built (Tue 15 Dec 2026, B16b, ADR 0020):** steps 1 and 3 above changed: `deploy-staging` runs on a push to `main`, after every landing (a landing is a push; `land` sends nothing) and on dispatch, once the repository variable `STAGING_DEPLOY` is `on`; the runner builds nothing (the host takes the release from the repository) and the key's forced command is `sudo -n /opt/cousj/bin/deploy.sh "$SSH_ORIGINAL_COMMAND"`.
- **Note as built (Mon 21 Dec 2026, B16c, first deploy):** step 4's migrations need Realtime's own tables, and the stack came up only after them. `deploy.sh` now starts the Realtime service alone, before the migrations, when `realtime.messages`, `realtime.topic()` or `realtime.send(jsonb, text, text, boolean)` is missing, and waits (up to `COUSJ_REALTIME_WAIT_SECONDS`, 300 s) until all three exist: a healthy container is no proof, since its health route answers while its migrations still run. It changes nothing where all three exist. The Realtime tenant row (`private_only` and the limits) is written after the last Realtime start of the run, since Realtime seeds that row again at every start (`SEED_SELF_HOST`); written before the restart, it was lost and the smoke test failed. A start of Realtime outside a deploy (a crash, a reboot) seeds it again too, so the row is also guarded in the database: `deploy.sh` installs a trigger `cousj_tenant_guard` on `_realtime.tenants` (before insert or update, for the row `realtime-dev` only) that forces `private_only` to true and the limits to the values of `infra/realtime/tenant.json` on every write, Realtime's own seed included. A later deploy replaces the trigger, so a changed limit applies; `smoke.sh` fails when the trigger is missing or off. On a first deploy the seeded row stays public until the statement that installs the trigger runs. The guard does not cover a session that sets `session_replication_role = replica` (only a superuser can, and it can also drop the trigger; Realtime's own seed does not), a dropped trigger (the smoke test catches it at the next deploy only) or a changed `SEED_SELF_HOST` behaviour in a new Realtime image (the pinned image is re-checked when it is bumped). The same note, on the host: `bootstrap-host.sh` makes `admin` with `adduser --ingroup admin` when the group `admin` already exists (Google's Ubuntu image has one), since `adduser` refuses a new user whose own group exists; for `deploy` an existing group of that name is refused (it could carry sudo rights or members that the group-name check cannot see). The guard SQL runs in one transaction, and each limit of `tenant.json` must be an int4, so a bad value leaves no trigger behind.
- **Note as built (Thu 24 Dec 2026, B101, the search burst):** `smoke.sh` ends its functions check with a warm-up of the search path: one `POST` each to `search-trips` and `trip-quote` with the publishable key as caller (nobody: PostgREST refuses `search_trips` to `anon`, so no member, no write, no rate-limit row), printed as `WARM <function> answered <status>` and never a failure. The functions router loads a function and its imports on its first call, so before this the first real search after a deploy met them unloaded (a cold search costs about 0.45 s more than a warm one). It saves little (some tens to a few hundred ms, one sample after 150 s idle on staging; the rest is the member's own database path, which a call with no member cannot warm) and only for a while (a worker lives at most 400 s, `workerTimeoutMs` in `main/index.ts`, and may be dropped sooner without traffic, so possibly only about a minute). The cause of the 04:57Z burst of 20 searches (0.8 to 2.4 s, 3 over their 2 s limit; added Sat 26 Dec 2026: 14 of the 17 answered searches matched no trip, `evidence/load/2026-12-24-staging-reads.md`) is not proven and this does not claim to fix it; a quiet spell without a deploy is not covered. `smoke.sh` runs from the new release folder, so it works on the deploy that lands it, with no second deploy.
- **Note as built (Thu 24 Dec 2026, B16c, fresh host):** the same holds for Storage: `b43_data_export_request` inserts into `storage.buckets`, which only the Storage service's own migrations make, so a fresh host stopped at that migration. `deploy.sh` now starts Storage before the migrations too, when the columns that migration writes are missing or `postgres` may not yet insert them, and waits (`COUSJ_STORAGE_WAIT_SECONDS`, 300 by default). Where they exist, nothing changes.
- **Note as built (Thu 24 Dec 2026, B16c, fresh host, Auth):** and for Auth: `b40_end_sessions` makes a `language sql` function over `auth.sessions`, which only Auth's own migrations make and which Postgres checks as it creates the function. `deploy.sh` starts Auth before the migrations when that table is missing or `postgres` may not delete from it, and waits (`COUSJ_AUTH_WAIT_SECONDS`, 300 by default). Where neither is so, nothing changes.
1. Manual `workflow_dispatch` with a git ref; the GitHub Environment `staging` requires **the student's approval** before any secret is exposed.
2. The runner builds the console (`vite build`) and the Edge Function bundle, and attaches them to the run.
3. It connects over SSH as `deploy`. The `authorized_keys` entry is restricted: `command="/opt/cousj/bin/deploy.sh",no-port-forwarding,no-pty`.
4. `deploy.sh <sha>`: fetch the release → `preflight.sh` → `backup.sh --pre-deploy` → apply migrations with the pinned Supabase CLI (`supabase db push --db-url` over the Docker network) → copy functions into the edge-runtime volume → copy the console build to Caddy's root → `docker compose up -d --wait` → `smoke.sh` → swap the `current` symlink.
5. **Free-host notes** (student answer, 28 Sep 2026; hosting order of 28 Sep): on option (a), Oracle, the host is up 24/7 and the run needs nothing more; only if Azure (option b), the run needs the VM up (inside the 07:00–23:00 window, or started by `staging-power` first); on the PC (option c) no inbound SSH exists, so the student runs `deploy.sh <sha>` locally with the same checks, and the workflow targets (a) or (b) only.
6. **Rollback:** migrations are forward-only (expand, then contract in a later release). A failed smoke test re-points `current` to the previous release and restarts the stateless services. A bad migration is fixed forward, or the database is restored from the pre-deploy dump (§13.3).
- **Note as built (Thu 24 Dec 2026, B18c):** `smoke.sh` also asks the console's own origin for its page and fails unless it answers 200 with HSTS and a CSP with no `unsafe-*` source and `frame-ancestors 'none'`. `deploy.sh` installs a release's console after the smoke test, so the check covers that release's Caddy site over the files already live; a first deploy has none, and prints `SKIP`.

#### 5.4.6 Oracle's idle reclaim (option a): real use, no synthetic load, and the watchdog
Hosting order of 28 Sep 2026. Facts read on 28 Sep 2026 at https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm unless another source is named.
- **The rule [V].** "Idle Always Free compute instances may be reclaimed by Oracle." Oracle deems an instance idle if, **during a 7-day period, all three** are true: "CPU utilization for the 95th percentile is less than 20%"; "Network utilization is less than 20%"; "Memory utilization is less than 20% (applies to A1 shapes only)". Oracle does not say what the network percentage is measured against [U], so the design never relies on it. In practice Oracle has e-mailed the owner and stopped the instance one week later; a stopped instance can be started again while its shape is available; converting the account to Pay As You Go avoids the stop [V-2nd, Oracle's notice as reproduced at https://blog.51sec.org/2023/02/oracle-cloud-cleaning-up-idle-compute.html]. Separately, "Accounts left idle for 30 days or more may be deemed abandoned and become eligible for suspension or termination" [V, https://www.oracle.com/cloud/free/faq/].
- **Why the real stack is enough.** Idle needs all three conditions at once, so one of them staying above 20 % keeps the A1 out of the rule. Ours is memory: the full profile held ≈ 5.3 GB of the 12 GB (≈ 44 %; ≈ 4.6 GB, ≈ 38 %, without GlitchTip) all day, because every service in it is long-running (Postgres and its shared buffers, Keycloak's JVM heap, OSRM's loaded graph, Realtime) (§3) [I, measured in B16]. The 5.3 GB are the §3 budgets, which are ceilings; the resident use can be lower, so the design watches Oracle's own number rather than trusting the estimate (verifier fix, 28 Sep 2026). CPU (95th percentile) and network will probably stay under 20 % with fictitious traffic [I], and the design does not try to raise them. Genuine periodic work adds to it: the nightly E2E run and backup, the monthly OSRM rebuild on the host (§9.1), the probe. *Amended Fri 18 Dec 2026 (ADR 0017): staging runs on the Google Cloud VM, not on Oracle, so this idle rule does not apply to it, and GlitchTip is not run, so the full profile is ≈ 4.6 GB.*
- **No synthetic load (our rule, consistent with Oracle's terms).** No CPU or memory burners (`stress-ng`, `lookbusy`, NeverIdle-style scripts), no speed-test loops, no mining, no memory allocated only to move Oracle's number, and no service kept running only for its footprint. Why [I]: the rule exists to give unused capacity back to the people waiting for it, the A1 pool is shared and often exhausted (§5.4.1), and a free account must follow Oracle's Cloud Services Agreement [V, FAQ]; burning shared capacity to look busy defeats the rule's purpose. If our genuine use ever falls under the line, the instance *is* idle: we accept Oracle's call, and the fallback below applies. Upgrading to Pay As You Go to escape the rule is excluded as well: it arms billing on the card, and everything stays $0.
- **The number that counts is Oracle's own.** `MemoryUtilization` in the `oci_computeagent` namespace ("Space currently in use. Measured by pages. Expressed as a percentage of used pages"), next to `CpuUtilization`; both are emitted only while the Oracle Cloud Agent's **Compute Instance Monitoring** plugin is enabled and running [V, https://docs.oracle.com/en-us/iaas/Content/Compute/References/computemetrics.htm]. The plugin stays on, so that Oracle sees the real use (B16 checks that it is on for the Ubuntu image [U]). Whether Oracle counts the page cache as used is not stated [U], so the floor below is read on Oracle's chart, not on `free -m`.
- **The floor: 30 %** of memory (3.6 GB), a 10-point margin above Oracle's line [I]. The foundations gate G-F (B22) records the first full week's `MemoryUtilization` chart (the lowest hourly mean); a reading under the floor is a warning, not an emergency: Oracle's line is 20 % over a whole week. **If that first week reads under 30 % with the full stack intact**, nothing is added to raise it: the reading is recorded at G-F as a known risk, (b) and (c) are kept ready, and the floor (the alarm and `idle_margin`) is lowered to that week's lowest hourly mean, rounded down, so it still warns on any further drop without a daily false alarm; the reading is never "fixed" with load (verifier fix, 28 Sep 2026).
- **Before B16 (verifier fix, 28 Sep 2026).** An A1 created early, to confirm the sign-up and the capacity (OQ-2), runs nothing real until B16 deploys the stack, so Oracle may deem it idle after 7 days and stop it. That is accepted and not worked around (no load, no stack started only to hold it): it is started again for B16, or created then; a stopped instance keeps its boot volume [I] and can be started again while its shape is available [V-2nd, the notice above].
- **The watchdog** (no new service, no new secret):
  1. **Oracle's alarms (free):** one OCI Monitoring alarm on the A1, `MemoryUtilization[1h].mean() < 30`, and one on the same metric's absence for 30 minutes (the instance is stopped or the agent has died), both sending to one OCI Notifications e-mail topic subscribed by the project address [I, exact expressions checked in B16]. Monitoring (500 million ingestion data points) and Notifications (1,000 e-mails a month) are Always Free [V]. The student creates both in the console and sends one test e-mail.
  2. **`uptime-probe`** (§14.4) is unchanged: an Oracle stop makes every monitor fail, so the student is e-mailed within 2 hours. Its first run of the day also reads `ops-health`'s `idle_margin` (below) and fails that one run when the margin is gone, so the warning arrives even if Oracle's e-mail is missed.
  3. **`ops-health` check `idle_margin`** (option a only): the lowest host memory-in-use sample of the last 24 h (`MemTotal − MemAvailable` from the host's `/proc/meminfo`, sampled every 15 minutes by the backup job's container, which already reports disk use) and `ok` when it is ≥ the floor (30 %, unless lowered by the rule above) [I]. Informational: it never turns the global `ok` false (§14.5).
  4. **Oracle's notice:** the idle e-mail reaches the tenancy's address (the USJ address) and leaves about a week [V-2nd].
  5. **Account activity:** the student signs in to the OCI console at least once a month (a calendar reminder, and at every mini-gate), which also reviews the alarms and the Always Free usage, so the account is never "left idle for 30 days" (what counts as account activity is not stated [U]).
- **What the student does.** On a warning (an alarm, the probe or a notice): find what dropped (a stopped service, a profile turned off, a crashed container) and bring the real stack back; nothing artificial is added. On a stop: start the instance from the console; the boot volume and its data are kept [I]; **never terminate it**, because a new A1 may not be obtainable (capacity). If the start fails for capacity: restore the latest backup on (b), only if Azure, or on (c) for the demo days, and one `dns-update.sh` call moves the name (§5.6.3); retry (a) weekly.

### 5.5 Production at USJ

What we deliver: the same compose files, `.env.example`, the scripts, the deployment guide (DG) and the runbooks. **What STI decides:** the hypervisor, the OS, the network zone, the certificates, the monitoring and the backup target (open question OQ-4).

| Item | Pilot (first semester; version 1 opens every USJ campus, index S0-30, and STI may close some at first: a campus is configuration) | Campus-wide (~15k accounts) |
|---|---|---|
| Topology | One VM running every profile except `idp-dev` and `mockwallet` | VM-A (apps: Caddy, Envoy, GoTrue, PostgREST, Realtime, Storage, Functions, OSRM) + VM-B (Postgres only); TLS or WireGuard between them |
| Size | 8 vCPU / 32 GB / 250 GB SSD [I] | VM-A 8 vCPU / 16 GB; VM-B 8 vCPU / 32 GB / 250 GB SSD (dedicated IOPS) [I; research 03 §5.4] |
| Availability target | 99.5% monthly (PLAN default) | 99.5%; planned maintenance outside 06:30–09:30 and 15:00–19:00 Beirut, the commute peaks |
| Data | Real members; Lebanon | same |
| Identity | USJ Entra only (§8.4) | same |
| Egress allowlist for STI's firewall | `login.microsoftonline.com`, `exp.host`, `api.mapbox.com` (extra 2, only if the traffic provider is on), IPT and BDL hosts (extra 3), the wallet partner (extra 6), the backup target, `download.geofabrik.de` (monthly OSRM refresh) | same |
| Edge behind USJ's WAF (added Wed 7 Oct 2026, ADD-SEC) | By default (e-mail 2, question 2) USJ's WAF fronts every public hostname: TLS ends at the WAF with STI's HARICA certificate (full chain, cross-certificate included) and is re-encrypted to Caddy, or reaches Caddy as plain HTTP on an isolated network (STI's choice, recorded in the DG); Caddy then uses STI's certificates (no ACME), turns HTTP/3 off and trusts only the WAF's addresses (`TRUSTED_PROXY_CIDRS`); the WAF follows the integration sheet (§7.4) | same |

### 5.6 Hosting evaluation: verified facts behind AR-1 … AR-3

#### 5.6.1 Student cloud credit in 2026
| Offer | What it gives (verified 27 Sep 2026) | Card? | Fit for CoUSJ |
|---|---|---|---|
| **GitHub Student Developer Pack** | "Free GitHub Pro while you are a student"; free Pro-level Codespaces; "$100 in Azure credit" for students 18+; Heroku "$13 USD per month" for 24 months [V, https://education.github.com/pack] | No card for the Azure part [V] | **GitHub Pro is used:** 3,000 Actions minutes, branch protection on a private repo |
| **DigitalOcean $200** (formerly in the Pack) | **Gone.** The last day to redeem was 31 Jul 2026, and every Pack credit, even one already redeemed, expired on 1 Aug 2026 [V-2nd, https://github.com/orgs/community/discussions/201240 ; https://www.digitalocean.com/community/questions/does-the-github-students-pack-removed-from-digitalocean] | — | Not available |
| **Azure for Students** | "$100 credit to use on Azure services within 12 months", renewable yearly while a student, "No credit card required", full-time university students, sign-up with the school e-mail [V, https://azure.microsoft.com/en-us/free/students]. Free services include 750 h a month each of the B1s, B2pts v2 and B2ats v2 VMs [V-2nd, Microsoft Q&A https://learn.microsoft.com/en-in/answers/questions/5891140/azure-for-students-cannot-create-b1s-vm-quota-erro]; student subscriptions are limited to a few regions, and B-series quota errors are common [V-2nd, same] | **No** | **Option (b), only if Oracle fails** (hosting order of 28 Sep 2026): the lean profile on a B2als v2 run on the 07:00–23:00 timer (§5.4.1); in every case off-site backups (Blob cool LRS **$0.01 per GB a month** [V]) and our Entra test directory (§8.3). The free-hours 1 GB VMs are too small for any profile; one may host the optional Uptime Kuma (§14.4). When the credit is used up, "your subscription and products will be disabled" unless upgraded [V] |
| Azure pay-as-you-go prices, drawn from the credit (West Europe, Azure Retail Prices API) | B2als v2 (2 vCPU / 4 GB) **$0.0432/h ≈ $31.5 a month**; B2as v2 (2 vCPU / 8 GB) **$0.0864/h ≈ $63 a month**; static public IPv4 **$0.005/h ≈ $3.65 a month** [V, https://prices.azure.com/api/retail/prices] | — | $100 covers about 1.5 months of an 8 GB VM, or 2.5–3 months of a 4 GB VM 24/7 (with IP and disk). **Staging must last from B16 to at least 28 Feb 2027**, so the credit could carry it only as option (b), only if Azure: the 4 GB lean profile on the 07:00–23:00 timer (≈ 4 months), then back to (a) or to (c) if the forecast falls short (§5.4.1) [I, arithmetic]. With Oracle as the host, the credit pays only cents of backup blobs [I] |
| Heroku $13 a month | Dynos with 0.5–1 GB RAM [I] | — | Cannot run Keycloak or the Supabase stack; not used |

#### 5.6.2 Supabase Cloud Free limits relevant to staging (the Plan B check)
| Limit (Free plan) | Value [V, https://supabase.com/pricing ; https://supabase.com/docs/guides/platform/compute-and-disk ; https://supabase.com/docs/guides/platform/free-project-pausing] | Consequence for a CoUSJ staging |
|---|---|---|
| Pausing | "Free projects are paused after 1 week of inactivity"; "a few user requests to the database each day over the previous week is enough to keep the project from being paused"; restorable for 1 year | A keep-warm job would be mandatory during judging |
| Compute | Nano: shared CPU, up to 0.5 GB RAM | PostGIS matching and `pgTAP` suites are slow; no headroom for a load test |
| DB connections | 60 direct connections; pooler 200 clients | Enough for staging |
| Database size / file storage / max upload | 500 MB / 1 GB / 50 MB | Enough for fictitious data |
| Egress | 5 GB | Tiles would have to be served elsewhere anyway |
| MAU / Edge Function invocations | 50,000 / 500,000 | Enough |
| Realtime | 200 concurrent connections, 2 M messages a month, 256 KB message | Enough for the demo; too low for a load test |
| Log retention / backups | 1 day / **not included** | Weak audit trail; our own nightly `pg_dump` needed |
| Auth hooks | Before User Created and Custom Access Token are available on Free [V, https://supabase.com/docs/guides/auth/auth-hooks] | The identity design works on Free |
| Session timeout controls | "Not included" | The 30-day forced re-login would need an app-side check |
| SSO/SAML | Not included (not needed: we use OIDC) | — |
| Third-party OAuth providers | Included | Keycloak and Azure both possible |
| Request logs | Edge logs record the caller's IP and an IP-derived latitude and longitude [V, research 12, PLAN F26] | A privacy row in the data inventory we would rather not need |
| Active projects | 2 | Fine |

**Verdict:** Cloud Free is workable as a fallback (Plan B, §5.6.4), but it diverges from production (dashboard config instead of `.env`, no timebox, pause risk, third-party IP logs). AR-1 stands.

#### 5.6.3 The free options, in the student's order (answer of Mon 28 Sep 2026: free options only; hosting order of 28 Sep: Oracle first)
No option needs a paid server or a bought domain; everything stays $0. The student tries them in this order before B16 (index OQ-SP-2); the first that works is staging, and a later one takes over if it stops working. The letters follow the try order since the hosting order of 28 Sep (records written before it use (a) Azure, (b) Oracle).

| | (a) Oracle Cloud Always Free | (b) Azure for Students credit (only if (a) fails) | (c) The student's PC + a free tunnel (the demo backup) |
|---|---|---|---|
| Host | Ampere A1 (ARM64, `VM.Standard.A1.Flex`): 2 OCPU / 12 GB in total for the tenancy (1,500 OCPU hours and 9,000 GB hours a month), 200 GB block storage, 10 TB egress a month [V] | B2als v2, 2 vCPU / 4 GB, EU region the subscription allows; static IPv4 (Standard SKU) | WSL2 on the student's PC (`memory=8GB`, §5.2.1) |
| Profile (§5.4.4) | **full** ≈ 4.6 GB (the 5.3 GB of the earlier design counted GlitchTip, which ADR 0017 dropped), **24/7**, no timer | **lean** ≈ 3.4 GB + 2 GB swap, on the 07:00–23:00 timer (only if Azure) | full without GlitchTip ≈ 4.6 GB |
| Out of pocket | **$0** [V] | **$0** (≈ US$25–35 a month drawn from the US$100 credit, §5.4.1) | **$0** (the PC's electricity) |
| Card | Checked at sign-up **for identity verification only; it is not charged unless the account is upgraded** [V]. Never upgrade | No [V] | No |
| Limits | A1 capacity can be scarce: "out of host capacity" means no free A1 shape in the home region for now; try another availability domain or retry later [V]. The home region is chosen once, at sign-up, and Always Free compute exists only there [V]. Idle instances may be reclaimed when CPU (95th percentile), network *and* memory all stay under 20 % for 7 days [V]; our real memory use (≈ 5.3 GB of 12, ≈ 44 %; ≈ 4.6 GB, ≈ 38 %, without GlitchTip, ADR 0017, amended Fri 18 Dec 2026) keeps it above that line with no synthetic load, and the watchdog warns at 30 % (§5.4.6) [I]. ARM64: every image in §3 must be multi-arch, checked when `images.lock` is built [I] | The credit runs out (the subscription is then disabled, never billed [V]); B-series quota and region limits [V-2nd]; staging off 23:00–07:00 during development (the timer) | Up only while the PC is on and online; the home upload speed caps the demo; a demo host, never the nightly E2E target. Funnel traffic has non-configurable bandwidth limits [V] |
| Free hostname (§7.1) | DuckDNS name → the A1's public IP | the same DuckDNS name → the static IPv4 | the tunnel's own name |
| **How the Keycloak issuer stays stable** | The issuer is `https://idp.<name>.duckdns.org/realms/usj-dev`. After a rebuild on a new IP, `scripts/dns-update.sh` sends one update call to DuckDNS (token from the host `.env`), and the names, the issuer, the Entra and Keycloak redirect URIs and the app builds stay as they were. Moving from (a) to (b), or back, is the same single DNS update | The same DuckDNS name. The static IPv4 is its own resource and is re-attached to a rebuilt VM, so neither the IP nor the name changes: no app rebuild, no redirect-URI change | **Tailscale Funnel** (the default tunnel here): free on every plan, and the name `https://<pc>.<tailnet>.ts.net` is tied to the device and the tailnet [V], so the issuer `https://<pc>.<tailnet>.ts.net:8443/realms/usj-dev` survives restarts and rebuilds as long as the PC keeps its Tailscale machine name. Funnel terminates TLS on the PC and its relays never decrypt the traffic [V]. It is a different issuer from (a)/(b): the PC host has its own `staging` app build and its own redirect URIs, registered once |
| If it fails | → (b); retry (a) later (§5.4.1, §5.4.6) | → (c) for the demo days, and Plan B (§5.6.4) | → **Cloudflare Quick Tunnel** (the student's example; no account, no domain): each start prints a new random `*.trycloudflare.com` name [V], so the issuer, the redirect URIs and the app's build-time API URL change with every start. Last resort only: one quick tunnel per origin (api, idp, console), each with its own random name, which the student writes into the host `.env` and the build at each start; Keycloak sign-in only (no Entra redirect to re-register); the sessions kept alive for the whole demo; a fresh `staging` build per session. Limits: 200 in-flight requests, no Server-Sent Events [V]; TLS ends at Cloudflare [I] |

Why the PC does not use the student's example tunnel by default: Cloudflare's tunnels keep a fixed name only on a domain added to a Cloudflare account, which the no-domain answer rules out, while Quick Tunnels change name at every start [V]. Tailscale Funnel gives the stable name for free [V].

**Open-source fallback for option (c) (added Wed 7 Oct 2026, ADD-TECH):** both tunnels above are proprietary services: Tailscale's client is BSD-3-Clause but its coordination server is closed [V, https://tailscale.com/opensource], and Cloudflare's relay is closed [I]. If USJ asks for an open path, **frp** (Apache-2.0 [V, https://github.com/fatedier/frp]) does the same job, with its server `frps` on the option (a) Oracle VM and its client `frpc` on the PC; the other way is a LAN-only demo on the PC through an `sslip.io` name (§7.1). Documented, not built; option (c) stays demo-only.

#### 5.6.4 Plan B: Supabase Cloud Free + a small sidecar
Supabase Cloud Free (EU, Frankfurt) holds the database, Auth, Realtime, Storage and Functions. A **sidecar** on whichever free option of §5.6.3 still works (≈ 1.5 GB [I]; the paid CX23 of the earlier design is dropped: free options only) holds Keycloak, OSRM, Caddy (tiles, console, www, MockWallet). Extra obligations: a keep-warm probe twice a day, our own nightly `pg_dump` over the pooler, the app-side 30-day re-login check, and a data-inventory row for Supabase's edge logs. The production path is then proven only by the weekly `compose-smoke` CI job.

---

## 6. Configuration and secrets

### 6.1 Four classes of configuration
| Class | Where it lives | Secret? | Changed by | Examples |
|---|---|---|---|---|
| **C1 Build-time public** | EAS environment variables (`EXPO_PUBLIC_*`), `VITE_*` for the console | **Never.** `EXPO_PUBLIC_*` values are inlined in plain text in the app [V, research 05 §7.2] | A rebuild | API URL, publishable key, `APP_ENV`, URL scheme |
| **C2 Server secrets and deploy-time config** | Host `/opt/cousj/.env` (0600); GitHub Environment secrets; EAS credentials; Supabase Vault for secrets Postgres itself needs | Yes | The student (staging) or STI (production), by hand | DB password, JWT keys, IdP client secrets, Expo access token |
| **C3 Business settings** | `app_settings` table (section 03 §1.6), edited in the console through the audited `admin_update_settings` | No | Admins | Cancellation windows, feature flags, `profile = demo` |
| **C4 Public runtime config** | `app_settings` rows marked public, served by `get_public_config()` | No | Admins (audited) or the deploy script | `auth.provider`, `app.min_version`, `app.maintenance`, `app.environment_label`, `wallet.provider`, `map.tiles_source`, `map.tiles_url`, `map.glyphs_url`, `map.sprite_url`, `support.contact_email` (`visibility = 'public'`) |

**Environment identity inside Postgres:** `deploy.sh` runs `ALTER DATABASE postgres SET app.env = '<APP_ENV>'` (and, for the auth hooks, `app.auth_allowed_providers`, `app.auth_allowed_tids` and `app.auth_allowed_email_domains`; for the console, `app.staff_mfa_required`, section 06 §4.5). SQL reads them with `current_setting('app.env', true)`. They are not in `app_settings`, so no console user can change which tenant is trusted [I; the hooks themselves belong to the identity design].

### 6.2 The committed `.env.example` files (names and comments only)
| File | Read by | Contains |
|---|---|---|
| `infra/compose/.env.example` | Compose on staging and production | Everything upstream's `.env.example` has [V], plus the CoUSJ block below |
| `supabase/functions/.env.example` | `supabase functions serve --env-file` (local) | Function secrets for local runs |
| `apps/mobile/.env.example` | `app.config.ts` locally; EAS env vars in CI | `EXPO_PUBLIC_*` only |
| `apps/console/.env.example` | Vite | `VITE_*` only |
| `infra/watchdog/.env.example` | The optional Uptime Kuma host (§14.4; the default `uptime-probe` keeps its token in GitHub secrets) | Admin password, the health token |

The CoUSJ block added to `infra/compose/.env.example` (names are final; values are placeholders):

| Variable | Example / allowed values | Secret | Notes |
|---|---|---|---|
| `APP_ENV` | `staging` \| `production` | no | `local` and `ci` are set by the tooling |
| `PUBLIC_BASE_DOMAIN` | `cousj-staging.duckdns.org` (options a/b), `<pc>.<tailnet>.ts.net` (option c) | no | Hostnames are derived from it (§7.1); a free name, never a bought domain (student answer, 28 Sep 2026) |
| `PUBLIC_HOST_MODE` | `subdomains` \| `single` | no | `subdomains` (default, production too): one label per service (§7.1). `single`: the PC host's one tunnel name, with services split by port and path (§7.1); Caddy then serves plain HTTP on 127.0.0.1 behind the tunnel and `preflight.sh` refuses `single` with `APP_ENV=production` |
| `DUCKDNS_TOKEN` | — | yes | Options a/b only: used by `scripts/dns-update.sh` to point the free name at the host's IP after a rebuild; never logged |
| `SUPABASE_PUBLIC_URL`, `API_EXTERNAL_URL` | `https://api.<PUBLIC_BASE_DOMAIN>`, `…/auth/v1` | no | Upstream names [V]; must be `https://` (preflight) |
| `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `JWT_KEYS`, `JWT_JWKS` | generated | secret key and `JWT_KEYS` yes | The new opaque keys and **ES256** signing keys, made by upstream's `utils/generate-keys.sh` then `utils/add-new-auth-keys.sh` [V, `.env.example`]. Clients get only the publishable key |
| `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY` | generated | yes | Legacy HS256 values still required by upstream [V]. No client or function of ours uses them; `env:check` fails if code references them |
| `AUTH_PROVIDER` | `keycloak` \| `azure` | no | Written into C4 by `deploy.sh`; production accepts `azure` only. *As built Thu 24 Dec 2026 (B16a): written on production only; staging keeps what is saved.* |
| `KEYCLOAK_ENABLED`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_SECRET`, `KEYCLOAK_ISSUER_URL` | `true`, `cousj-supabase`, …, `https://idp.<domain>/realms/usj-dev` | secret yes | Mapped to `GOTRUE_EXTERNAL_KEYCLOAK_*` in our override: GoTrue's built-in `keycloak` provider, the one provider type for the mock (§8.2, 08 §5.1; amended Wed 7 Oct 2026, ADD-AUTH) [I: exact GoTrue names checked in the auth spike] |
| `AZURE_ENABLED`, `AZURE_CLIENT_ID`, `AZURE_SECRET`, `AZURE_TENANT_URL` | `true`, GUID, …, `https://login.microsoftonline.com/<tenant-id>` | secret yes | Upstream exposes `GOTRUE_EXTERNAL_AZURE_ENABLED/CLIENT_ID/SECRET/REDIRECT_URI` [V, compose]; the tenant URL maps to the provider's URL setting [I] |
| `AUTH_ALLOWED_TIDS` | comma-separated GUIDs | no | Written to `app.auth_allowed_tids` |
| `AUTH_ALLOWED_EMAIL_DOMAINS` | `usj.edu.lb,net.usj.edu.lb` (production) | no | Defence in depth only; never used for authorisation |
| `GOTRUE_SESSIONS_TIMEBOX` | `720h` | no | The 30-day forced re-SSO. The field exists in the Auth source [V]; the env name follows its envconfig convention [I] |
| `ENABLE_EMAIL_SIGNUP`, `ENABLE_PHONE_SIGNUP`, `ENABLE_ANONYMOUS_USERS` | `false`, `false`, `false` | no | Upstream defaults are `true`/`true`/`false` [V]: we switch the first two **off**, so SSO is the only way in |
| `ADDITIONAL_REDIRECT_URLS` | `cousj-staging://auth/callback,https://console.<domain>/auth/callback` | no | Becomes `GOTRUE_URI_ALLOW_LIST` [V] |
| `REALTIME_TENANT_MAX_CONCURRENT_USERS` … | §12 values | no | Mapped to Realtime's `TENANT_MAX_*` [V, source] |
| `EXPO_ACCESS_TOKEN` | — | yes | Expo "enhanced push security" [V] |
| `EXPO_PUSH_URL` | Expo's push API base (`…/--/api/v2`) | no | *Added Fri 13 Nov 2026 (B13b):* `ExpoPushProvider` sends only to this URL and has no default, so nothing reaches a real host until it is set; the fake Expo Push server's address in tests and locally, Expo's own from B13c |
| `INTERNAL_FUNCTIONS_SECRET` | 32+ random bytes | yes | Also stored in Vault for `pg_net` callers |
| `MAPBOX_TOKEN` | — | yes | Extra 2 only: the Edge Function secret used by `trip-quote` and `eta-live` (section 04 §3.6); empty means `traffic.provider = 'none'` (the free OSRM estimate) |
| `MOCKWALLET_WEBHOOK_SECRET`, `WALLET_PROVIDER`, `WALLET_ALLOW_MOCK` | …, `mock`, `false` | secret yes | Extra 6 |
| `RESTIC_REPOSITORY`, `RESTIC_PASSWORD`, `AZURE_ACCOUNT_NAME`, `AZURE_ACCOUNT_KEY` | `azure:cousj-backups:/staging` | yes | restic's Azure backend [I] |
| `OPS_HEALTH_TOKEN` | random | yes | Header token the watchdog probe (`uptime-probe`, or Uptime Kuma if used) sends to `ops-health` |
| `ACME_EMAIL` | the project account address (the student's USJ address) | no | Let's Encrypt contact |
| `KC_DB_URL`, `KC_DB_USERNAME`, `KC_DB_PASSWORD` (added Wed 7 Oct 2026, ADD-TECH) | `jdbc:postgresql://db:5432/keycloak`, `keycloak`, … | password yes | Staging Keycloak's own database and role in the stack's PostgreSQL (§8.2); `idp-dev` profile only; never set in production |
| `KC_BOOTSTRAP_ADMIN_USERNAME`, `KC_BOOTSTRAP_ADMIN_PASSWORD` (added Wed 7 Oct 2026, ADD-TECH) | `kcadmin`, … | password yes | Keycloak's temporary bootstrap admin (§8.2) [V, https://www.keycloak.org/server/configuration]; `idp-dev` profile only; never set in production |
| `STAFF_PERSONA_PASSWORD` (added Thu 24 Dec 2026, B16) | 16 to 128 letters, digits and `. _ ~ + = -` | yes | Typed by the student on the host. `demo-reset.sh` sets it on the two demo staff accounts of the Keycloak realm before it gives them a role (the B16 card; 08 §5.1); `idp-dev` profile only; never set in production |
| `TRUSTED_PROXY_CIDRS` (added Wed 7 Oct 2026, ADD-SEC) | empty (staging a/b: clients connect directly); `127.0.0.1/32` (option c, behind Tailscale Funnel); the WAF's egress ranges (production behind USJ's WAF, from STI) | no | The only sources whose `X-Forwarded-For` Caddy believes (§7.2, client-IP chain); `preflight.sh` refuses `0.0.0.0/0` and `::/0` |
| `EDGE_RATE_AUTH_PER_MIN`, `EDGE_RATE_API_PER_MIN` (added Wed 7 Oct 2026, ADD-SEC) | `30`, `600` | no | The per-client-IP edge limits of §7.2 (from the security step on); production values set at B100 from the k6 profile and STI's answer on campus NAT (OQ-WAF-3) |
| `EDGE_TLS_MODE`, `EDGE_BIND_ADDRESS` (added Fri 18 Dec 2026) | empty (= `acme`) and empty (all addresses) | no | How TLS ends at the edge (§7.4): `acme` (Caddy's own Let's Encrypt certificates, the default), `files` (STI's certificate and key from `$COUSJ_DATA_DIR/certs`) or `http` (plain HTTP from the WAF on an isolated network). `EDGE_BIND_ADDRESS` is the one host address that serves ports 80 and 443; the `http` mode needs it and `TRUSTED_PROXY_CIDRS`. `EDGE_SITE_SCHEME` is derived by the host scripts' Compose call (`http://` for `http`, else empty), never typed |
| `WAF_ENGINE_MODE`, `WAF_BLOCKING_PARANOIA` (added Wed 7 Oct 2026, ADD-SEC) | `DetectionOnly` \| `On`; `1` … `4` | no | The test WAF only (`waf` profile, §7.4); unused in production |

### 6.3 Secret inventory (who holds what, per environment)
| Secret | local | staging | production | Rotation |
|---|---|---|---|---|
| Postgres password, JWT keys, Supabase secret key, Realtime/Vault/Supavisor keys | Generated by the CLI | Host `.env` + password manager | STI's vault; **regenerated at handover**, nothing reused from staging | JWT keys: on suspicion, and at handover (the runbook covers the key rotation) |
| Keycloak admin password, client secret and database password (`KC_DB_PASSWORD`; amended Wed 7 Oct 2026, ADD-TECH) | Dev defaults (not secret; local only) | Host `.env` | — (no Keycloak) | At each staging rebuild |
| Entra client secret | — | Test-directory app: 6-month secret in host `.env` | USJ app registration: **6–12 months**, rotation runbook and calendar reminder handed to STI | Microsoft caps secrets at 24 months and recommends under 12 [V, research 07 A.2 #4] |
| Expo access token, FCM v1 service-account key | EAS project (student's project account) | same | USJ's own Expo org and Firebase project | Yearly, and at handover |
| APNs key (.p8) | — | Only if USJ grants an Apple team | USJ's Apple account | Per Apple policy |
| Mapbox access token (extra 2) | Optional (`traffic.provider = 'none'` without it) | Edge Function secret `MAPBOX_TOKEN` | USJ's token (STI decides, 04 OQ4-2) | Yearly |
| MockWallet HMAC secret (extra 6) | Dev value | Host `.env` | — (the partner's own secret instead) | At each rebuild |
| restic password, storage account key | — | Host `.env` + **offline copy** in the password manager | STI's vault + escrow | A lost restic password means lost backups: two copies |
| GitHub: staging SSH deploy key, Codemagic/EAS tokens | — | GitHub Environment `staging` (required reviewer: the student); Codemagic env group | — | On suspicion; every CI token after any supply-chain alert (research 05 §7.3) |
| ~~GlitchTip secret key and DB password~~ | — | *dropped (amended Fri 18 Dec 2026, ADR 0017: GlitchTip is not run)* | — | — |
| DuckDNS token (options a/b; student answer 28 Sep 2026) | — | Host `.env` + password manager | — (production uses USJ's DNS) | On suspicion |

### 6.4 How values are created (Claude never does this)
- `scripts/gen-secrets.sh` prints fresh random values **to the terminal**, grouped by variable name. The student pastes them into the host `.env` and the password manager. The script never writes a file.
- `supabase/docker/utils/generate-keys.sh` and `add-new-auth-keys.sh` (upstream [V]) create the key set on the host itself.
- Claude may write and change `.env.example` files, scripts and docs. It never creates, reads or edits a real `.env`, and it verifies **variable names only**.

### 6.5 Guards (all in `pr-checks`)
| Check | Fails when |
|---|---|
| `gitleaks` (pre-commit + CI, full history ~~weekly~~ *nightly, amended Sat 17 Oct 2026, B02b: 09 §5.3's `security-deep` job*) | Any secret pattern, including custom rules for Supabase secret keys, JWTs and PEM blocks |
| `env:check` | A variable used in compose, functions or app config is missing from its `.env.example`, or vice versa; an `EXPO_PUBLIC_`/`VITE_` name contains `SECRET`, `PRIVATE`, `SERVICE_ROLE`, `PASSWORD` or `KEY` (except `PUBLISHABLE_KEY`); code references the legacy `SERVICE_ROLE_KEY` |
| `cleartext-guard` | §5.2.4 |
| `stack-parity` | The Postgres/PostGIS versions of the CLI's local image differ from `infra/compose/images.lock` (the PostGIS 3.3 trap: research 03 verification #24) |
| `profile-guard` | A production `.env.example` default turns on `idp-dev`, `mockwallet` or `waf` (`waf` added Wed 7 Oct 2026, ADD-SEC) |
| `.gitignore` | Contains `.env`, `.env.*`, `!.env.example`, `records/`, `*.pem`, `*.p8`, `google-services*.json` except the non-secret fixture |

---

## 7. Domains, hostnames and TLS

### 7.1 Hostnames
| Label | staging, options a/b (`<PUBLIC_BASE_DOMAIN>` = the free DuckDNS name, e.g. `cousj-staging.duckdns.org`) | staging, option c (`PUBLIC_HOST_MODE=single`, one Tailscale Funnel name `<pc>.<tailnet>.ts.net`) | production (proposed; STI decides, OQ-4) | Serves | Public? |
|---|---|---|---|---|---|
| `api` | `api.cousj-staging.duckdns.org` | `https://<pc>.<tailnet>.ts.net` (port 443) | `api.cousj.usj.edu.lb` | Envoy: `/auth/v1`, `/rest/v1`, `/realtime/v1`, `/storage/v1`, `/functions/v1` | Yes |
| `console` | `console.cousj-staging.duckdns.org` | `…ts.net:10000` (its own origin) | `console.cousj.usj.edu.lb` | Admin console SPA | Yes (role-gated) |
| `tiles` | `tiles.cousj-staging.duckdns.org` | `…ts.net/tiles/` | `tiles.cousj.usj.edu.lb` | PMTiles, style, glyphs, sprites | Yes |
| `www` | `www.cousj-staging.duckdns.org` | `…ts.net/` (the paths Envoy does not use) | `cousj.usj.edu.lb` | Privacy notice, charter, account-deletion page (Google Play asks for a web deletion link [V, research 07 B.1 #13]), `.well-known/assetlinks.json` and `apple-app-site-association` later | Yes |
| `idp` | `idp.cousj-staging.duckdns.org` | `…ts.net:8443` (its own origin) | — | Keycloak realm `usj-dev` (`/admin` returns 404 at Caddy) | Yes (non-prod only) |
| `pay` | `pay.cousj-staging.duckdns.org` | `…ts.net/pay/` | — | MockWallet pages (extra 6) | Yes (non-prod only) |
| `status` | only with the optional Uptime Kuma VM: its own DuckDNS name (e.g. `cousj-status.duckdns.org`) | — | STI's monitoring | Uptime Kuma status page | Yes |
| `waf-api`, `waf-console`, `waf-tiles`, `waf-errors` (added Wed 7 Oct 2026, ADD-SEC; from B50a) | `waf-api.cousj-staging.duckdns.org` and so on (full profile only) | — | — (USJ's own WAF fronts the normal names) | The same services as `api`, `console`, `tiles` and `errors`, reached **through the test WAF** (§7.4) | Yes (staging only; never the demo or DAST target) |

**The staging hostname (student answer, Mon 28 Sep 2026: no bought domain).**
- **Options a/b: a free DuckDNS name.** DuckDNS gives free `<name>.duckdns.org` names, updated by one HTTPS call with the account token; every sub-subdomain (`api.<name>.duckdns.org`, `idp.…`) shares the parent's records [V, https://www.duckdns.org/spec.jsp], so the §7.1 labels work without any extra record. `duckdns.org` is on the Public Suffix List [V, https://publicsuffix.org/list/], so Let's Encrypt counts our certificates against `<name>.duckdns.org` alone, not against every DuckDNS user [I, from Let's Encrypt's per-registered-domain limit]. Caddy gets one HTTP-01 certificate per label. The name follows the host, not the IP (`scripts/dns-update.sh`), which is what keeps the issuer stable (§5.6.3). The free name is chosen at B16; `cousj-staging` is an example.
- **Option c: the tunnel's name.** Tailscale Funnel exposes one name and only ports 443, 8443 and 10000 [V, https://tailscale.com/kb/1223/funnel], so `PUBLIC_HOST_MODE=single` puts `idp` and `console` on their own ports (their own origins) and `tiles`, `www` and `pay` on paths of the `api` origin; the TLS certificate is Funnel's.
- **$0 fallback on any public IP:** `api-<ip-dashed>.sslip.io`-style names, which work with Let's Encrypt [V, https://nip.io/]. They tie every URL (Entra redirect URIs, app builds) to the IP, so they stay stable only while the host keeps its IP (on option a, the A1's public IP, which a rebuild may change [I]; on option b, only if Azure, the static IPv4); they are the fallback if DuckDNS is down. Unlike `duckdns.org`, neither `sslip.io` nor `nip.io` is on the Public Suffix List [V, read 28 Sep 2026], so every user shares one Let's Encrypt allowance and a request can be rate-limited; then retry later or switch between `sslip.io` and `nip.io` [V, https://nip.io/] (verifier fix, 28 Sep 2026).

### 7.2 Caddy rules (the `Caddyfile` template, `infra/caddy/Caddyfile.tmpl`)
- **TLS:** Caddy's automatic HTTPS (ACME, Let's Encrypt) in staging on options a/b (the free DuckDNS name, §7.1); on the PC (option c, `PUBLIC_HOST_MODE=single`) Tailscale Funnel terminates TLS on the PC and Caddy listens on plain HTTP on 127.0.0.1 only, so every public hop is still TLS; there Caddy sends `X-Forwarded-Proto: https` upstream, so GoTrue and Keycloak (`KC_PROXY_HEADERS=xforwarded`) see the public scheme [I, checked on the first PC run]. In production: either ACME, or `tls /certs/fullchain.pem /certs/privkey.pem` for STI's HARICA certificates. USJ's DNS carries a HARICA verification record [V, research 03 §5.6]. TLS 1.2 minimum (Caddy's default also offers 1.3); port 80 only redirects.
- **Containers reach the public names too** (the single-issuer rule, §5.2.3: GoTrue fetches the issuer by its public URL). On options a/b the public IP is the provider's NAT address, so the override gives Caddy the Docker network aliases `api.<PUBLIC_BASE_DOMAIN>` and `idp.<PUBLIC_BASE_DOMAIN>`: containers reach Caddy directly, with the same certificate, without leaving the VM [I]. On option c they go out through the Funnel and back [U, checked on the first PC run]. B16's sign-in check proves the path on the chosen host (verifier fix, 28 Sep 2026).
- **Headers on every site:** `Strict-Transport-Security: max-age=31536000; includeSubDomains` (no `preload` until STI decides), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: geolocation=(), camera=(), microphone=()`; `-Server` removes the server banner.
- **`console`:** the CSP of 06 §6.2, which owns it (amended Wed 7 Oct 2026, ADD-SEC-RECON; it replaces research 05 §7.4.4's), with `connect-src https://api.<domain>` (*amended Fri 18 Dec 2026: `https://errors.<domain>` is gone with that host*; no `'self'` and no `wss://`: the console uses no Realtime, section 06 §6.2) and `frame-ancestors 'none'`.
- **`api`:** `reverse_proxy 127.0.0.1:8000` with WebSocket pass-through; request body limit 6 MB (Storage uploads are ≤ 2 MB, §11), and 64 KiB on `/rest/v1/*` and on `/functions/v1/*` except `media-upload` (`request_body { max_size 64KiB }`, answered with 413 [V, https://caddyserver.com/docs/caddyfile/directives/request_body]; exact matcher in B50a [I]; amended Wed 7 Oct 2026, ADD-SEC: the JSON cap of §7.4).
- **Blocked paths:** `idp` `/admin*` → 404; `api` `/pg/*` and `/analytics/*` → 404 (Studio's internal routes are never public) [I].
- **Logging without PII (AR-7):**
  ```
  log {
    output file /data/caddy/logs/access.log { roll_size 10MiB roll_keep 10 roll_keep_for 336h }
    format filter {
      request>remote_ip ip_mask 16 32
      request>client_ip ip_mask 16 32
      request>uri query { delete * }
      request>headers>Authorization delete
      request>headers>Apikey delete
      request>headers>Cookie delete
      resp_headers>Set-Cookie delete
    }
  }
  ```
  The `ip_mask`, `query` and `delete` filters are Caddy features [V, https://caddyserver.com/docs/caddyfile/directives/log]. With `query { delete * }`, any `?code=` of an OAuth callback never reaches a log. Whether the wildcard form is accepted is checked in the Caddy step [U]; the fallback lists the keys explicitly (`code`, `state`, `access_token`, `refresh_token`, `apikey`, `token`, `lat`, `lng`).
  **Note as built (Tue 15 Dec 2026, B16a):** checked: Caddy 2.11.9 accepts `delete *` but deletes only a parameter literally named `*` (`modules/logging/filters.go`), and a local run logged `?code=` and `?apikey=` in full. The template drops the whole query instead (`request>uri regexp \?.*$ ?redacted`) and also deletes the `Location` response header; `tools/checks/caddyfile.test.ts` applies the rule to sample URIs.
- **Rate limits** (security step, custom Caddy build with `caddy-ratelimit`, Apache-2.0 [V]): `/auth/v1/*` 30 requests a minute (`EDGE_RATE_AUTH_PER_MIN`) and everything else on `api` 600 a minute (`EDGE_RATE_API_PER_MIN`), each counted per **full client IP** (`{client_ip}`, from the client-IP chain below); the address is masked only when it is written to the log (amended Wed 7 Oct 2026, ADD-SEC: it said "per masked IP", which would have put a whole /16 in one bucket). Business limits stay in SQL (section 03 §1.6).
- **Client-IP chain** (added Wed 7 Oct 2026, ADD-SEC; needed with or without a WAF; built in B16). One client address must reach every per-IP limit and the sign-in audit, and no client may choose it.
  - **Caddy** global options [V, https://caddyserver.com/docs/caddyfile/options]:
    ```
    {
      servers {
        trusted_proxies static {$TRUSTED_PROXY_CIDRS}
        client_ip_headers X-Forwarded-For
        trusted_proxies_strict
        timeouts {
          read_header 10s
          read_body 30s
        }
      }
    }
    ```
    The `timeouts` block closes slow headers and slow bodies (Caddy's `read_body` has no timeout by default [V, https://caddyserver.com/docs/caddyfile/options]); the values are [I], tuned in B16 so the largest photo upload still fits, and proved by 08 PT-EDGE-01 (added Wed 7 Oct 2026, ADD-SEC).
    By default no proxy is trusted, so `{client_ip}` is the TCP peer [V]; the Caddyfile has no `trusted_proxies` line when `TRUSTED_PROXY_CIDRS` is empty [I]: compose sets `CADDY_TRUSTED_PROXIES=-on` only for a non-empty list, and the `servers` block imports `sites/trusted-proxies{$CADDY_TRUSTED_PROXIES}.caddy`, which holds that line or nothing (amended Fri 18 Dec 2026; it said `deploy.sh` does this, and it never did). `trusted_proxies_strict` reads `X-Forwarded-For` from the right, so a value a client wrote before a trusted proxy appended its own is never taken [V, same page]. `reverse_proxy` ignores incoming `X-Forwarded-*` values from untrusted sources and writes its own [V, https://caddyserver.com/docs/caddyfile/directives/reverse_proxy]; on `api` it also sets `header_up Sb-Forwarded-For {client_ip}`, which replaces any value the client sent [I, proven by PT-RATE-05].
  - **GoTrue** (our compose override): Sb-Forwarded-For forwarding on, so its per-IP limits and `auth.audit_log_entries` record the client's address, not Caddy's. The setting exists in the pinned `gotrue:v2.196.0` as `SbForwardedForEnabled`, default off [V, https://raw.githubusercontent.com/supabase/auth/v2.196.0/internal/conf/configuration.go]; its env name `GOTRUE_SECURITY_SB_FORWARDED_FOR_ENABLED=true` [V, https://github.com/supabase/auth/blob/master/README.md; field in `SecurityConfiguration` at v2.196.0]; Auth reads the header's first value (amended Wed 7 Oct 2026, verifier fix: the env name was marked [I]), and spike **S-EDGE-1** (B16) proves it takes effect. Auth's README says the header must be fully trusted [V, https://github.com/supabase/auth/blob/master/README.md]: only Caddy writes it. If S-EDGE-1 finds that the `/token` limiter ignores it, `GOTRUE_RATE_LIMIT_HEADER=Sb-Forwarded-For` is set too [V, same README].
  - **Envoy** listens on 127.0.0.1 only, so every forwarding header it sees was written by Caddy. It passes `Sb-Forwarded-For` unchanged and never takes a client-supplied `X-Forwarded-For` as the client address; if the vendored Envoy config trusts forwarded hops, our override limits it to one hop, Caddy [I, checked in S-EDGE-1; the vendored directory is never edited in place, §5.4.4].
  - **Browser origins** (*as built Thu 31 Dec 2026, B50; ASVS 3.4.2*): on the API site Caddy drops the gateway's `Access-Control-Allow-Origin` and `-Credentials` headers for every `Origin` but the console's, so no other web page can read an HTTP answer. The apps are not browsers, so CORS does not apply to them.
  - **Request id** (*as built Thu 24 Dec 2026, B50; 08 §15.6*): on the API site Caddy gives each call one UUID (`{http.request.uuid}`), sends it upstream as `X-Request-Id` in place of any value the client sent, puts it on every answer of the site (the limiter's 429 and the 404 too; an upstream's own `X-Request-Id` is dropped, except on a WebSocket upgrade, where an upstream that sets one repeats the same value), lists it in `Access-Control-Expose-Headers` for the console's browser (Envoy's CORS policy sends `expose_headers: *` too, which does not cover credentialed calls, so the two lines add up), and writes it to the access log as `request_id`; a client's own `X-Request-Id` is not logged (a header of another name, such as one with underscores, is logged like any other client header, and Envoy refuses it). Envoy would replace the id, because Caddy's `X-Forwarded-For` makes the call an outside one: `infra/envoy/entrypoint.sh` starts the vendored Envoy entrypoint on a copy of the listener template the gateway mounts (`infra/envoy/lds.template.yaml`) with `preserve_external_request_id: true` added (`infra/envoy/request-id.sed`; the vendored folder stays unedited) and refuses to start when the line did not land. Safe only because Envoy listens on 127.0.0.1 behind Caddy. PostgREST's `audit_log.request_id`, Auth and the Edge Functions then see the id of the answer and of the log.
  - **Option (c), the PC:** Tailscale Funnel hands the stream to Caddy on 127.0.0.1, so `TRUSTED_PROXY_CIDRS=127.0.0.1/32` and the address comes from the `X-Forwarded-For` that Tailscale's proxy adds [V-2nd, https://docs.openclaw.ai/gateway/tailscale; U, checked on the first PC run]. If Funnel adds none, every request shares one address: the PC host then raises the two edge limits, the SQL per-member limits (03 §1.6) carry the protection, and the demo notes say so.
  - **Behind a WAF** (§7.4): `TRUSTED_PROXY_CIDRS` holds the WAF's egress ranges, and the WAF overwrites or appends `X-Forwarded-For`; it never passes a client's value as its own.
  - Tests: PT-RATE-05 and PT-RATE-06 (08 §14.3); AC-ARCH-17.
- **`/healthz`** (added Wed 7 Oct 2026, ADD-SEC): `GET` and `HEAD https://api.<domain>/healthz` need no key. Caddy forwards the request to Envoy's `/auth/v1/health` and adds the publishable key itself (public by design, §6.2), so the answer is 200 only when Caddy, Envoy and GoTrue answer; the body carries no personal data; `Cache-Control: no-store` [I, exact Caddyfile in B16]. It is the health URL for a WAF or load-balancer pool monitor (§7.4) and for `uptime-probe` (§14.4). (Whether `GET /auth/v1/health` passes Envoy without a key is unverified; this path settles it.)

### 7.3 App identifiers, schemes and redirect URIs
| | local | staging | production |
|---|---|---|---|
| Android package / iOS bundle ID | `app.cousj.dev` | `app.cousj.staging` | `lb.edu.usj.cousj` (reserved for **USJ's** store accounts; never built in a personal account, research 07 A.2 #9) |
| URL scheme | `cousj-dev` | `cousj-staging` | `cousj` |
| OAuth return URL (app) | `cousj-dev://auth/callback` | `cousj-staging://auth/callback` | `cousj://auth/callback`; universal/app links on `cousj.usj.edu.lb` later |
| GoTrue callback registered at the IdP | `http://api.<LAN>.sslip.io:54321/auth/v1/callback` (Keycloak only) | `https://api.<PUBLIC_BASE_DOMAIN>/auth/v1/callback` (options a/b, e.g. `https://api.cousj-staging.duckdns.org/auth/v1/callback`); the PC host adds `https://<pc>.<tailnet>.ts.net/auth/v1/callback` | `https://api.cousj.usj.edu.lb/auth/v1/callback` |
| App icon / banner | "DEV" badge | "TEST · fictitious data" ribbon | none |

The three variants have different IDs, so all three can be installed side by side on the borrowed Android phone.

### 7.4 Running behind a WAF (added Wed 7 Oct 2026, ADD-SEC)

The 7 Oct instruction asks the selected solution to show its compatibility with USJ's security mechanisms, « notamment le WAF » (`00-brief-addendum-2026-10-07.md`). Which WAF USJ will use is unknown: research saw a WAF block page and cookies on usj.edu.lb that look like F5 BIG-IP, which is **inferred**, not confirmed (research 02 #12). E-mail 2, question 2, asks (index OQ-EB-44; OQ-WAF-1). Until it is answered, the working assumptions are e-mail 2's default (compatibility shown with an open-source WAF, the OWASP Core Rule Set, in front of our test environment, plus an STI integration sheet, a security test plan and a pentest report) and, for production: USJ's WAF fronts every public hostname, terminates TLS and adds `X-Forwarded-For`, with no bot defence on `api.*`.

**What changes behind a WAF**
| Topic | Design |
|---|---|
| Client IP | The WAF's egress ranges go into `TRUSTED_PROXY_CIDRS`; Caddy, GoTrue and Envoy follow the client-IP chain of §7.2 |
| TLS | The WAF terminates TLS with STI's HARICA certificate and serves the **full chain, cross-certificate included**: HARICA's 2021 roots chain to its 2015 hierarchy through cross-certificates [V, https://news.harica.gr/tags/rootca], and the app trusts system CAs only (08 §16.2) from Android 8 (05 §1.2). The oldest Android of the device matrix (API 26) is tested against that chain before go-live [U]. From the WAF to Caddy: re-encrypted, or plain HTTP on an isolated network (STI's choice, in the DG). Caddy uses STI's certificates (no ACME, so port 80 need not cross the WAF) with HTTP/3 off, so it advertises no `Alt-Svc` the WAF may not carry [I]; HSTS is set once, by Caddy. STI measures testssl's grade-A target (AC-ARCH-3) on the WAF endpoint. As built (18 Dec 2026): `EDGE_TLS_MODE=files` is the re-encrypted choice (a `tls` line per site, the pair mounted read-only at `/certs`; `preflight.sh` checks that it covers every name, matches the key and has not expired), `EDGE_TLS_MODE=http` the isolated-network choice (`http://` sites, automatic HTTPS off, `X-Forwarded-Proto` taken from the WAF, so `TRUSTED_PROXY_CIDRS` is required), `acme` stays the default |
| Bot defence | None on `api.*` and `tiles.*`: no JavaScript challenge, client-side integrity check, CAPTCHA or JavaScript-based DoS mitigation. A native app cannot run them; F5 says JavaScript challenges break mobile apps unless its commercial Anti-Bot Mobile SDK is built in, which stays out of scope [V, Sources]. On `console.*`, nothing injected into pages: the console's CSP (`script-src 'self'`, 06 §6.2) blocks injected scripts, and its E2E run fails on any CSP violation |
| Block response | On `api.*`: a JSON `403` `{"code":"edge_blocked","support_id":"…"}` with `Content-Type: application/json`, instead of a default HTML page (F5's default block page answers 200 OK [V-2nd, Sources]). The app and the console handle both shapes as `edge_blocked` (05 §4.4, 06 §8.2) |
| WAF logs | A personal-data sink (tokens in headers; coordinates and message text in bodies and WebSocket frames): the sheet asks STI to mask them; the test WAF logs no headers or bodies (08 §16.6, §19.1) |
| Health | `GET /healthz` on `api.*` (keyless, §7.2); `HEAD /style.json` on `tiles.*`; `GET /` on `console.*` and `www.*` |

**The STI integration sheet** (published as DG chapter 14, `docs/dg/waf-integration.md`, 09 §9.2; its one-page summary is the dossier's Annex I, 08 §24). The values below are the design; the sheet carries the values measured in the WAF lane.
| Item | Value |
|---|---|
| Hostnames | `api.*`, `console.*`, `tiles.*`, `www.*` (§7.1). `idp.*` and `pay.*` never exist in production. *Amended Fri 18 Dec 2026:* `errors.*` is gone, because no error-tracking server is run (ADR 0017), so the sheet has four names, not five |
| Methods | `GET`, `HEAD`, `POST`, `OPTIONS` only (the CRS default list [V, Sources]); `OPTIONS` is the CORS preflight from the console's origin to `api.*`. The integration HTTP-surface suite records every method used and fails on any other |
| Paths on `api.*` | `/auth/v1/*` (authorize, the callback with `code` and `state`, token, logout, user, settings, health); `/rest/v1/rpc/*` (`POST`, JSON); `/rest/v1/<view>` reads with PostgREST filter syntax in the query string (console); `/realtime/v1/websocket` (`GET` with `Upgrade`); `/storage/v1/object/sign/*` (signed photo URLs, X1); `/functions/v1/*` (`POST`, except `ops-health`, which answers `GET` and `HEAD` only, with `x-ops-token`; `media-upload`; `wallet-webhook` from the partner, X6); `/healthz` |
| Content types | `application/json` (every RPC and function call); `multipart/form-data` **with a filename** for the photo (X1: one part, `image/jpeg`; never a raw `image/*` body, which CRS rule 920420 blocks at paranoia level 1 and which Azure's WAF counts against its body limit [V, Sources]); on `tiles.*`, `GET` with `Range` (206 answers) for `.pmtiles`, plus `.pbf`, `.json` and `.png` files |
| Request headers | `apikey` (the publishable key, public by design), `Authorization: Bearer <JWT>` (about 1–2 KB), `x-client-info`, `Prefer`, `Content-Profile` / `Accept-Profile`, `Range` (tiles), `x-ops-token` (`ops-health` only). The WAF drops any client `Sb-Forwarded-For` (Caddy overwrites it anyway) |
| Size limits | JSON bodies ≤ 64 KB [I; the largest RPC body is measured in the lane]. Our side enforces it too (amended Wed 7 Oct 2026, ADD-SEC): Caddy caps `/rest/v1/*` and `/functions/v1/*` except `media-upload` at 64 KiB (§7.2), and the test WAF's `infra/waf/coraza.conf` has a phase-1 rule that refuses an `application/json` request with `Content-Length` above 65536 with status 413, so PT-WAF-04 meets the cap at the WAF itself. Coraza does not support ModSecurity's `SecRequestBodyNoFilesLimit` [V, https://raw.githubusercontent.com/corazawaf/coraza/main/coraza.conf-recommended], and its `SecRequestBodyLimit` must stay above the photo; a chunked body without `Content-Length` is left to Caddy's cap [I, exact rule in B50a]; the photo ≤ 2 MB plus the multipart overhead; Caddy's 6 MB stays the outer limit (§7.2); headers ≤ 16 KB; URLs ≤ 4 KB [I] |
| WebSocket | `wss://api.<host>/realtime/v1/websocket`; `Upgrade` allowed; idle timeout ≥ 60 s (the client heartbeat is every 25 s [V, https://supabase.com/docs/guides/realtime/protocol]); no caching or buffering. Frame types depend on the protocol version the client pins (§12): `vsn=1.0.0` sends text frames, JSON only; `vsn=2.0.0` also sends **binary** frames for broadcast [V, same page], so a "JSON text only" rule is safe only with 1.0.0, which the app pins explicitly (§12) [V: without the explicit pin current realtime-js speaks 2.0.0]. The largest frame is measured in the lane. Frames carry live positions and join tokens: no frame logging, or masked. The console opens no WebSocket (06 §6.2). The `Origin` that React Native sends is recorded in the lane [U] |
| Scoped exclusions (expected) | CRS 931130 (off-domain reference, paranoia level 2 [V, Sources]) on `api.*` `/auth/v1/authorize`, argument `redirect_to` only: the console sends `redirect_to=https://console.<host>/auth/callback` (06 §4.2), so it fires **in production too**; in staging also on `idp.*`, argument `redirect_uri`. Candidates kept or dropped by the lane [I]: 942430 / 942440 on the free-text arguments of the chat, note and report RPCs; the PostgREST filter syntax of the console's reads; (the Sentry envelope content type on `errors.*` is gone with that name, ADR 0017). Each exclusion names host, path, argument and rule ID, with its reason and the test that needs it, in `infra/waf/cousj-exclusions.conf` (CRS format, which STI can translate to its product) |
| Exemptions (bot and DoS features only; signatures still apply) | The wallet partner's webhooks (`/functions/v1/wallet-webhook`, X6, production only): HMAC-signed (08 §10.6) and limited to the partner's address ranges. The uptime probe (`/healthz`, `HEAD /style.json`, `ops-health`) by path, or by source if STI runs its own monitor. The k6 source during an announced load test. STI's own scanners |
| Client IP | The WAF overwrites or appends `X-Forwarded-For`; STI gives its egress ranges for `TRUSTED_PROXY_CIDRS` (§7.2) |
| Logs | Mask `Authorization`, `apikey`, `Cookie`, `access_token`, `refresh_token`, `code`, `code_verifier`, `state`, `lat`, `lng` and the free-text arguments; no WebSocket frame payloads; retention 30 days or less; read by STI security only; the SIEM retention stated |
| TLS | The HARICA full chain with the cross-certificate; re-encryption or an isolated network; Caddy on STI's certificates, without ACME or HTTP/3; one HSTS header |
| Traffic profile | Morning peak 06:45–08:15 Beirut: about 10 requests a second on average, bursts of 100, about 2,000 WebSocket connections (§15.1); B101's measured k6 profile replaces these figures, so STI can set its DoS thresholds |
| Health URL | `GET https://api.<host>/healthz` → 200, keyless |
| API description | an offline OpenAPI 3.1 file of the public surface (`/rest/v1/rpc/*`, `/functions/v1/*`, `/auth/v1/*` paths, methods and JSON schemas), generated from `security/rpc-matrix.yaml` and the zod schemas, handed to STI with the sheet and never served (08 API8, AZ-11) [I, generator in B50a] |
| Evidence | "Passes the OWASP CRS 4.25 LTS at paranoia level *n* with *N* documented exclusions", from the lane's last green run in blocking mode (`evidence/waf/<date>/`); never "compatible with USJ's WAF" before STI has tested it |

**The evidence: the WAF lane (`waf` profile, B50a)**
- **As built, Wed 23 Dec 2026 (B50a part 1; ADR 0026):** local only, as its own Compose project (`infra/waf/docker-compose.waf.yml`, profile `waf`) with a stand-in for the API; no staging name, no weekly job yet. Query strings are removed from its logs.
- **As built, Thu 24 Dec 2026 (B50a, the weekly job):** `waf-lane.yml` (Saturday 13:17 UTC) runs the lane's own cases, then `int:test` and `idp:test` through the lane in front of the runner's local stack, and keeps the would-block events and the exclusion list as an artefact. The Android suite, the console Playwright run and the k6 smoke are not in it: they wait for the `waf-*` names.
- **Engine:** our Caddy build plus `coraza-caddy` v2.6.x (OWASP Coraza, Apache-2.0; WebSocket connections pass while the WAF is active since v2.6.0 [V, https://api.github.com/repos/corazawaf/coraza-caddy/releases]) with the OWASP CRS **4.25 LTS** (4.25.2 of 2 Oct 2026 [V, https://api.github.com/repos/coreruleset/coreruleset/releases]); the lane records the exact CRS version it ran. coraza-caddy does **not** inspect WebSocket frames, so the lane cannot show compatibility with a WAF's frame limits: the sheet gives the measured frame types and sizes instead.
- **Separate hostnames:** the `waf-*` labels (§7.1) reach the same stack through the test WAF; the normal labels stay outside it, so the jury demo, ZAP (DAST) and the self-pentest's raw-HTTP cases never meet a false positive and keep testing the application itself.
- **Wiring** [I, settled in B50a]: Caddy terminates TLS for `waf-*` (as an appliance would) and hands the request to the `waf` container on the Docker network, which forwards it to an internal Caddy listener serving the normal sites; that listener trusts the `waf` container's address (`trusted_proxies`), so the lane also exercises the client-IP chain of §7.2. GoTrue has one external URL, so the IdP callback hop (`/auth/v1/callback`) and the Keycloak pages stay on the normal names; the lane report says so.
- **Modes:** `WAF_ENGINE_MODE=DetectionOnly` from B50a, blocking paranoia 1 and detection paranoia 2: every would-block event is fixed or becomes a scoped exclusion. **Blocking mode** (`On`) is switched on at the start of B99, aiming at blocking paranoia 2 on `waf-api` and `waf-console`; the claim states the level reached.
- **What runs through it:** the weekly `waf-lane` job (09 §5.4): the core Android suite with an `e2e` build pointed at `waf-api` (configuration only, §1 principle 3), the console Playwright run with a `waf-console` build, the integration HTTP-surface suite, the `/healthz` probe and a short k6 smoke. "Compatible" means all of them green in blocking mode (08 PT-WAF-02).
- Only on the full profile (option a); on (b) or (c) see §5.4.4.

---

## 8. Identity per environment

### 8.1 Summary
| | local / CI | staging | production |
|---|---|---|---|
| IdP | Keycloak `usj-dev` (container) | Keycloak `usj-dev` **and** our Entra test directory | USJ Entra ID |
| GoTrue provider(s) enabled | `keycloak` | `keycloak` + `azure` | `azure` only; every other method off |
| `AUTH_PROVIDER` (C4) | `keycloak` | `keycloak` by default; `azure` for the "real Microsoft page" demo | `azure` |
| Allowed `tid` values | Fake USJ tenant `11111111-1111-4111-8111-111111111111` | Fake tenant + the test directory's tenant ID | `2ad96934-43e5-41c2-9761-f335fe214cc3` [V, research 03 §4.1] |
| Allowed e-mail domains (defence in depth) | `demo.usj.test`, `net.demo.usj.test` | + `<testdir>.onmicrosoft.com` | `usj.edu.lb`, `net.usj.edu.lb` |
| Users | ≈ 40 personas + edge personas | the same + ≈ 6 Entra test users | real members |
| Session timebox | — | 720 h | 720 h |

### 8.2 Keycloak realm `usj-dev`
- The realm is exported to `infra/keycloak/realm-usj-dev.json` and is the source of truth. It is imported at start (`--import-realm`). In local and CI runs Keycloak keeps `KC_DB=dev-file` (a throwaway file inside the test container, re-imported at each start). **In staging it runs on PostgreSQL** (amended Wed 7 Oct 2026, ADD-TECH; it was `dev-file` there too, which Keycloak's documentation calls "not suitable for production use-cases" [V, https://www.keycloak.org/server/db]): `KC_DB=postgres`, with its own database `keycloak` and its own role `keycloak` in the stack's PostgreSQL 17 (Keycloak supports PostgreSQL 14 to 18 [V, same page]), never inside the app's `postgres` database and with no grant on it; `KC_DB_URL`, `KC_DB_USERNAME` and `KC_DB_PASSWORD` come from the host `.env` (names only in `.env.example`). With the `idp-dev` profile, `deploy.sh` drops and recreates that database on every rebuild, so the realm is still re-imported from git; `backup.sh` never dumps it; production never creates it, because only the `idp-dev` profile does [I]. This is acceptable because it is a mock holding fictitious users defined in git, and never production [I]. *As built, Sun 27 Dec 2026 (B16a):* `deploy.sh` makes that database once and never drops it, so an existing realm is kept and a changed realm file does not update it. The file is mounted from a copy named by its content, outside the releases, so Keycloak is recreated only when its image, settings or realm file change.
- Client `cousj-supabase`: confidential, standard flow only, redirect URI = the GoTrue callback of §7.3; **PKCE not required on this client**; valid post-logout redirect URI `https://console.<domain>/login` (06 §4.4) (amended Wed 7 Oct 2026, ADD-AUTH: "PKCE required" is withdrawn). PKCE protects the app ↔ GoTrue leg (`flowType: 'pkce'`, 08 §5.4). GoTrue → Keycloak is a confidential client with its secret, and GoTrue's `keycloak` provider does not require PKCE (`RequiresPKCE()` returns false [V, https://raw.githubusercontent.com/supabase/auth/master/internal/api/provider/keycloak.go]; that it then sends no `code_challenge` is [I], checked in S-AUTH-1), so a PKCE-required client could refuse every sign-in.
- **Protocol mapper `custom_claims` (withdrawn Wed 7 Oct 2026, ADD-AUTH, and replaced by the flat mappers below, because GoTrue's built-in `keycloak` provider would nest it at `custom_claims.custom_claims`):** it was a JSON claim `{ "tid": <user attribute>, "oid": <stable UUID attribute>, "roles": [...], "acct": 0|1 }`, so Keycloak's tokens match Entra's claim shape (research 03 §4.4). The auth designer owns the claim details.
- **Flat protocol mappers (added Wed 7 Oct 2026, ADD-AUTH).** The mock uses one provider type, GoTrue's built-in `keycloak` provider (§6.2; 08 §5.1). It reads Keycloak's **userinfo** endpoint and copies every claim except `sub`, `name`, `email` and `email_verified`, as is, into `identity_data.custom_claims` [V, https://raw.githubusercontent.com/supabase/auth/master/internal/api/provider/keycloak.go]. So the client `cousj-supabase` has five flat mappers, each with **Add to userinfo** on (Add to ID token on too):

| Claim | Mapper type | Source | Claim JSON type |
|---|---|---|---|
| `tid` | User Attribute | user attribute `tid` (the fake USJ tenant; `foreign.tenant` carries another) | String |
| `oid` | User Attribute | user attribute `oid` (a fixed UUID per persona; missing for `no.oid`) | String |
| `acct` | User Attribute | user attribute `acct` (`0`; `1` for `guest.acct1`) | int |
| `xms_edov` | User Attribute | user attribute `xms_edov` (`true`) | boolean |
| `roles` | User Realm Role, multivalued | the realm roles `student`, `teacher`, `psg` | String |

The claims then sit at `custom_claims.tid`, `custom_claims.oid` and so on, exactly where GoTrue's Azure parser leaves Entra's (it removes only the registered claims and keeps `tid`, `oid`, `acct` and `xms_edov` [V, https://raw.githubusercontent.com/supabase/auth/master/internal/api/provider/oidc.go]), so one set of hooks reads both providers. The four attributes are declared in the realm's user profile, because Keycloak 24 and later keep only declared attributes while "Unmanaged attributes" is off [V, https://www.keycloak.org/docs/24.0.5/upgrading/]. The provider always asks for `profile email` and appends the scopes the app sends, so `openid` reaches Keycloak through the app's `openid profile email` (05 §6.1) [V, keycloak.go]. Spike S-AUTH-1 (a) confirms this shape on the pinned GoTrue, and the pgTAP fixture T-HOOK-BUC-10 keeps it (08 §5.5, §5.13).
- **Personas** (all fictitious, e-mail domain `net.demo.usj.test` for students or `demo.usj.test` for teachers and PSG, section 02 §14.2): the ≈ 40 demo members (students, teachers, PSG) from the seed, plus edge personas that must be **refused**: `guest.acct1` (`acct=1`), `foreign.tenant` (`tid=22222222-2222-4222-8222-222222222222`), `lookalike` (`@usj.edu` domain), `no.oid` (missing `oid`). Their passwords live in `infra/keycloak/personas.example.md` as dev-only values. They are not secrets, but gitleaks allow-lists that file only. *Amended Thu 22 Oct 2026 (B07):* the realm is generated from `packages/test-fixtures/personas.json` (`pnpm realm:gen`; 40 members, 14 named and 26 from research 05 §8.1's lists, plus the four edge personas); every persona has the same dev-only password, which the realm file also holds because Keycloak imports it, and which no gitleaks rule matches, so no allowlist is needed. The client secret, the redirect URI and the post-logout URI are import placeholders (`${KEYCLOAK_SECRET}`, `${GOTRUE_CALLBACK_URL}`, `${CONSOLE_LOGIN_URL}`) filled from the container's environment: `infra/compose/docker-compose.dev.yml` gives the local values (not secrets, §6.3) and staging sets its own (B16). The login page's banner is the realm's display name, "CoUSJ demo sign-in · fictitious accounts only", not a custom theme.
- Staging: `KC_HOSTNAME=https://idp.<PUBLIC_BASE_DOMAIN>` (options a/b) or `https://<pc>.<tailnet>.ts.net:8443` (option c); the issuer stays the same across rebuilds because the free name does (§5.6.3). `KC_PROXY_HEADERS=xforwarded`, `KC_HTTP_ENABLED=true` (behind Caddy), bootstrap admin from `.env` (`KC_BOOTSTRAP_ADMIN_*`, §6.2), `/admin` reachable only by SSH tunnel.

### 8.3 Our own Entra test directory (staging only)

*(Note, Wed 23 Dec 2026: this test directory is not made. AT-1 stays dropped and the Azure for Students subscription is in USJ's tenant, used for backup storage only; decisions log, 17 Dec 2026.)*

Purpose: show the **real Microsoft sign-in page** and exercise the Supabase **Azure** provider path (tenant pin, `custom_claims` from Entra), without touching USJ's tenant.
1. **The student** signs up for Azure for Students with a **personal Microsoft account** (PLAN D7), not the USJ account, so the new directory is not inside USJ's tenant. The sign-up creates a default directory on Entra ID Free [I, checked first in AT-1: Microsoft's "free account" link for customers who cannot create a tenant leads to the Azure free account, not Azure for Students [V, https://learn.microsoft.com/en-us/entra/fundamentals/create-new-tenant], so it does not prove this path (options table below; amended Wed 7 Oct 2026, verifier fix); the spike confirms which tenant the student subscription lands in]. The directory is Entra ID Free and should outlive the credit: when the Azure credit is used up, the subscription is disabled, not the directory [I, checked in AT-1]. With Oracle hosting staging (option a), the credit is drawn only by the backup blobs, so it lasts its 12 months [I].
2. Name it "CoUSJ Test Directory (fictitious)". Create ≈ 6 users `@<testdir>.onmicrosoft.com` whose names match seed personas, and fill in each user's **Email** (`mail`) property with their user principal name (added Wed 7 Oct 2026, ADD-AUTH): Supabase's Azure provider needs Microsoft to return an e-mail address [V, https://supabase.com/docs/guides/auth/social-login/auth-azure], and a user created without a licence or mailbox may have an empty `mail` [I, checked in AT-1].
3. App registration **"CoUSJ staging"**: single tenant; Web platform; redirect `https://api.<PUBLIC_BASE_DOMAIN>/auth/v1/callback` (plus the PC host's `https://<pc>.<tailnet>.ts.net/auth/v1/callback` if option c is used; never a Quick Tunnel name); scopes `openid profile email` (no `offline_access`, 08 §5.2; amended Wed 7 Oct 2026, ADD-AUTH); **no Graph permissions** (remove the default `User.Read` if the portal adds it [I]); a second Web redirect URI `https://console.<PUBLIC_BASE_DOMAIN>/login` for the console's sign-out (06 §4.4); optional claims `acct`, `email`, `xms_edov`, `given_name`, `family_name` (critic pass: without `xms_edov` hook rule B7 refuses every Entra user, and without the two name claims the profile falls back to splitting `name`, 02 §6.1.1); app roles `Student`, `Teacher`, `PSG`, **assigned directly to users** (assigning groups needs Entra ID P1 [V, research 07 A.2 #1]); a 6-month client secret.
4. **MFA trap:** new tenants have security defaults on, which force every user to register MFA [I]. Keep them on, because USJ probably enforces MFA too, and register the demo personas' authenticator codes in the password manager. The demo script signs in before the jury arrives (research 07 R9).
5. **Honesty rule:** the deck says "our own Microsoft test directory with fictitious users", never "USJ's Microsoft".

**Options checked (Oct 2026; added Wed 7 Oct 2026, ADD-AUTH).** The addendum allows « une authentification locale ou un environnement Microsoft Entra gratuit » for design and pre-selection, so the 18 Jan submission may sign in with Keycloak, this test directory or both; the switch to USJ's tenant is configuration (§8.4–§8.5). Whether the « version finale » is the version deployed with STI after selection is asked in e-mail 2, question 1 (index OQ-EB-43; default: the submission uses test sign-in and is ready to switch). The ways to get a free Entra directory, as checked:

| Option | Finding | Use |
|---|---|---|
| Microsoft 365 Developer Program E5 sandbox | Not eligible: limited to Visual Studio Professional or Enterprise subscribers, ISV and partner programme members, and Premier or Unified support customers [V, https://learn.microsoft.com/en-us/office/developer-program/microsoft-365-developer-program-faq] | none |
| A new workforce tenant from the Entra admin center | Paid customers only; free and trial customers cannot create additional tenants [V, https://learn.microsoft.com/en-us/entra/fundamentals/create-new-tenant, page dated 29 Jul 2026, updated 21 Aug 2026] | none |
| The default directory created at the Azure for Students sign-up (step 1 above) | The same page sends customers who cannot create a tenant to a "free account" that links to the Azure free account (https://azure.microsoft.com/pricing/purchase-options/azure-account), not to Azure for Students [V, same page]. That an Azure for Students sign-up made with a **personal** Microsoft account (never the @net.usj.edu.lb account, whose subscription would sit in USJ's tenant) creates a default directory in which the student is Global Administrator and can create users and app registrations is [I], checked first in AT-1. A Microsoft Q&A thread reports an Azure for Students user who could not open Entra ID (the answers point to the offer's limited Entra access or a sign-in to the wrong tenant) [V-2nd, https://learn.microsoft.com/en-us/answers/a/1641494]. If it fails, AT-1 moves down this list; the Azure free account is a further option only if the student passes its card check [I] (amended Wed 7 Oct 2026, verifier fix: the "free account" link had been read as Azure for Students) | **planned path** (AT-1 Branch B) |
| Fallback 1: an STI test registration in USJ's tenant | Only if STI offers it | AT-1 Branch A |
| Fallback 2: an Entra External ID tenant under the student subscription | First 50,000 monthly active users free [V, https://azure.microsoft.com/en-gb/pricing/details/microsoft-entra-external-id]; needs an Azure subscription [V, https://learn.microsoft.com/en-us/entra/external-id/customers/quickstart-tenant-setup]; its claims (`acct`, `xms_edov`, the tenant) are not checked against our hooks [U] | to **show** the Microsoft sign-in page only, never as the claim-shape proof |
| Fallback 3: Keycloak only | Explicitly allowed for design and pre-selection (ADD-AUTH) | always available; said plainly in the deck |

AT-1 tries the planned path first (time box: index OQ-ST-29) and moves down this list when an option fails; the gate record says which one was used.
### 8.4 USJ Entra (production): what STI does, from the deployment guide
Register "CoUSJ" in tenant `2ad96934-…` (single tenant, Web redirect `https://api.cousj.usj.edu.lb/auth/v1/callback`), create the secret, add optional claims `acct`, `email`, `xms_edov`, `given_name` and `family_name`, optionally create the app roles `Student`, `Teacher`, `PSG` (§8.4.1 item 8; assigning groups to them needs Entra ID P1), leave "Assignment required" off (item 9), ask for tenant-wide admin consent for `openid profile email` (STI's call, §8.4.1 item 6), then paste the four `AZURE_*` values into the production `.env`. STI works from the numbered request of §8.4.1 (amended Wed 7 Oct 2026, ADD-AUTH: `offline_access` is no longer requested, 08 §5.2; app roles are optional and "Assignment required" stays off, §8.4.1 items 8–9). Set `AUTH_PROVIDER=azure` and `AUTH_ALLOWED_TIDS=2ad96934-43e5-41c2-9761-f335fe214cc3`, and leave `KEYCLOAK_ENABLED=false`. **No code change.** Nothing is ever created in USJ's tenant by the student.

#### 8.4.1 STI registration request: the checklist (added Wed 7 Oct 2026, ADD-AUTH)
STI fills this in its own tenant; the student never does. Each item gives the value we ask for and, where the choice is STI's, our default. DG chapter 05 copies it (09 §9.2). It goes to STI with the go-live handover (B113), or earlier if STI offers a test registration (AT-1 Branch A).

| # | Setting | Value we ask for | Why |
|---|---|---|---|
| 1 | Tenant | `2ad96934-43e5-41c2-9761-f335fe214cc3` (USJ) [V, research 03 §4.1] | The only tenant the hooks accept in production (08 §5.1) |
| 2 | Name and supported account types | "CoUSJ"; **single tenant** | Tenant pin (08 §5.6) |
| 3 | Platform and redirect URIs | **Web**: `https://api.cousj.usj.edu.lb/auth/v1/callback` (GoTrue) and `https://console.cousj.usj.edu.lb/login` (the console's post-logout page: Entra accepts a `post_logout_redirect_uri` only if it is a registered redirect URI [V, https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc]). No SPA or mobile platform; implicit and hybrid flows off | GoTrue exchanges the code server-side (§7.3) |
| 4 | Front-channel logout URL | none | The console keeps its session in memory only and forbids framing (`frame-ancestors 'none'`, 06 §6.2), so a logout frame would have nothing to clear [I] |
| 5 | Client secret | one secret of **6–12 months**, given only to the person who fills the production `.env`; rotation runbook RB-03 and a calendar reminder | Supabase's Azure provider uses a client secret (08 OQ-S1) |
| 6 | API permissions and consent | delegated `openid`, `profile`, `email` only; no `offline_access` (08 §5.2), no `User.Read` or other Microsoft Graph permission. **Consent is STI's call**; our default request: STI grants **tenant-wide admin consent** for these three, so members see no consent page | 08 §5.2; index OQ-ID-1 |
| 7 | Optional claims (ID token) | `acct`, `email`, `xms_edov`, `given_name`, `family_name` (Token configuration, or `optionalClaims.idToken` in the manifest [V, https://supabase.com/docs/guides/auth/social-login/auth-azure]) | Without `xms_edov` hook rule B7 refuses everyone; without the names the profile splits `name` (02 §6.1.1) |
| 8 | App roles (optional) | `Student`, `Teacher`, `PSG`, only if STI wants the console's role totals to come from Entra (08 §5.2); otherwise the e-mail domain rule applies | Console statistics only |
| 9 | User assignment | "Assignment required?" **No**: every tenant member may sign in, and the hooks refuse guests, other domains and banned members (08 §5.5). Assigning groups instead needs Entra ID P1 [V, research 07 A.2 #1] | index OQ-ID-2 |
| 10 | Branding | display name "CoUSJ", the app icon, home page `https://cousj.usj.edu.lb`, privacy notice and charter URLs on the same host (final paths set in B43 [I]), publisher domain `usj.edu.lb` | What members see on Microsoft's pages |
| 11 | The `mail` attribute | every account that will use CoUSJ (students, teachers, PSG, contracted staff, part-time teachers) has its e-mail (`mail`) filled in: Supabase's Azure provider refuses an account that returns no e-mail [V, same Supabase page] | index OQ-ID-3 |
| 12 | **The client ID never changes** | Keep this one registration for the life of the database: **rotate the secret, never the registration**. Entra's `sub` differs for each application and GoTrue keys the identity on `sub`, so a new registration locks every member out (08 §5.6; runbook stub RB-AUTH-RELINK) | 08 §5.6 |
| 13 | Values handed back | the Application (client) ID, the secret and its expiry date, the tenant URL of §6.2. STI sets `AZURE_ENABLED=true`, `AZURE_CLIENT_ID`, `AZURE_SECRET`, `AZURE_TENANT_URL`, `AUTH_PROVIDER=azure`, `AUTH_ALLOWED_TIDS=2ad96934-43e5-41c2-9761-f335fe214cc3`, `AUTH_ALLOWED_EMAIL_DOMAINS=usj.edu.lb,net.usj.edu.lb`, `KEYCLOAK_ENABLED=false` and the console's `VITE_IDP_END_SESSION_URLS` (06 §4.4); `deploy.sh` then writes `app.auth_allowed_providers` (`azure`) and the other GUCs (§6.1) | No code change (§8.5) |
| 14 | Go-live acceptance run | with 4–6 STI test accounts in the real tenant: a student, a teacher and a PSG member sign in on Android and in the console; a guest (`acct=1`) and an `hdf.usj.edu.lb` account are refused with the generic message; an account with MFA signs in; the console's Sign-out passes through Microsoft's sign-out and lands on `/login`; the checks of 08 §5.12 pass. Recorded in the DG | 08 §5.12 |

### 8.5 The switch and its acceptance checks
- Staging demo: an admin sets the public config key `auth.provider` to `azure` (audited), and the app's sign-in button opens the Microsoft page. Setting it back to `keycloak` restores the mock. The app shows one button, "Sign in with your USJ account", whatever the provider.
- **A production build refuses `keycloak`:** the allowed providers are compiled from `APP_ENV`.
- Acceptance: (1) a Keycloak persona and an Entra test user both sign in on staging and get the same JWT claim shape; (2) the edge personas are refused with the error the identity design defines; (3) `compose-smoke` with `APP_ENV=production` and `KEYCLOAK_ENABLED=true` fails preflight.

---

## 9. Routing, ETAs and map tiles

### 9.1 OSRM
- **Input:** Geofabrik `lebanon-latest.osm.pbf` (≈ 50 MB [V, research 04]), checked against its `.md5`. It covers the whole country, so one graph serves every USJ campus, from Ras Maska (Koura) in the north to Bramieh (Saida) in the south and Zahlé and Taanayel in the Bekaa, and every member area around them (campus update of 2 Oct 2026; the campus points are in `docs/design/campuses.md`, all inside Lebanon). No campus needs a second extract.
- **Build** (`scripts/osrm-build.sh`, same container image as the server): `osrm-extract -p /opt/car.lua` → `osrm-partition` → `osrm-customize`, into `data/osrm/<pbf-date>/`.
- **Serve:** `osrm-routed --algorithm mld --max-table-size 100 --max-viaroute-size 10`, on the Docker network only. Its own logging is set to `warning`; there is no public route to it, so no access log holds coordinates (research 09 §3.5).
- *Amended Fri 25 Dec 2026 (B15):* `osrm-routed` runs at `--verbosity ERROR`: at warning level it writes a failed request's target, coordinates included (04's note of the same day).
- *As built, Wed 23 Dec 2026 (B15; ADR 0024):* the build is `tools/osrm/build.ts` (`pnpm osrm:build`), not `scripts/osrm-build.sh`. It writes `.osrm/current/` (a real folder, with the extract's date in `dataset.txt`) after a trial load. The monthly refresh below is built as the next two lines say.
- *As built, Wed 23 Dec 2026 (B15, host side):* `deploy.sh mapdata graph <yyyymmdd> <sha256>` takes the built graph as one tar over the deploy key, installs it as `data/osrm/<date>` with a `current` link, restarts `osrm` on it, asks it for one route and records `route.osrm_dataset_version`; a graph that fails any of these is taken out and the last recorded one put back. While `current` exists, `compose()` turns the `routing` profile on and sets `OSRM_URL`, so nothing is typed on the host. The host's `osrm` service is limited to 1.5 GB of memory (512 MiB since Thu 24 Dec 2026, 04 §3.1).
- *As built, Wed 23 Dec 2026 (B15, the refresh):* the workflow `route-data` (the 4th of each month, or by hand) builds the graph in GitHub Actions, asks it the two golden routes, checks that every campus of `campuses.json` is within 500 m of a road and reachable (`tools/osrm/check.ts`), reports the graph's size on disk and in memory, and sends it with `mapdata graph` only while the repository variable `ROUTE_DATA_SEND` is `on`. Not built: the Jounieh → CST pair on its own (its start was never recorded; the Kaslik pair covers that road), a seed place per campus (each is routed from the Kaslik start) and the per-campus ± 10 % check (no distance is recorded yet). The server it measures has the host's command and 1.5 GB limit (512 MiB since Thu 24 Dec 2026).
- *As built, Sat 26 Dec 2026 (B15):* the build now fails, and nothing is sent, when a route of `golden/routes.json` with a recorded distance is not within 10 % of it: the three golden routes against the design's figures, and one route per campus against what the graph installed on staging that day first answered.
- **Monthly refresh**, blue/green: build the new date directory → start a temporary OSRM on it → run the golden checks (Jounieh → CST and Dora → CST must return 18–23 km and 8–11 km respectively, research 04 §3.3; plus one route to each active campus's reference point from a seed place in its area, which must return a route within ± 10 % of the distance recorded when B23 first builds it [I], campus update of 2 Oct 2026) → swap the `current` symlink → restart. On failure the old graph stays. On option (a), Oracle's 12 GB A1, the blue/green build runs on the host, as above (real periodic work, §5.4.6). **Only if Azure, on option (b)'s 4 GB host** (lean profile, §3) the build does not run on the host: `osrm-build.sh` (and, quarterly, `tiles-build.sh`) run on the PC or a CI runner, the result is copied into `data/osrm/<pbf-date>/` (or `data/tiles/`), and the temporary OSRM for the golden checks starts only after the live one is stopped, so the host never holds two graphs; routing uses the degraded mode below for that minute [I; verifier fix, 28 Sep 2026].
- **Degradation:** if OSRM is unreachable, distances use `haversine × 1.4` (floored at ×1.2), flagged `estimated = true`, and a retry job recomputes them (research 04 §3.3). The domain design owns where that flag is stored.

### 9.2 Traffic provider adapter (ETA)
- **Section 04 §3.6 owns the adapter; this is its deployment view** (integration pass, 27 Sep 2026). The shared Deno module `_shared/traffic-provider.ts` is used by the Edge Functions `trip-quote` and `eta-live` (01's earlier `eta-compute` and `route-compute` are retired). `traffic.provider` = `none` (**the default and always available**: OSRM free-flow × the time-of-day factors `eta.tod_factors`) or `mapbox` (Mapbox Directions `driving-traffic`, extra 2, after spike S-TRF-1).
- **Verified facts (27 Sep 2026):** TomTom's Traffic API market coverage does **not list Lebanon** [V, https://docs.tomtom.com/traffic-api/documentation/tomtom-maps/v1/product-information/market-coverage], so its free tier gives no live traffic here. Google Routes' traffic-aware routing needs a Cloud billing account [V, https://developers.google.com/maps/documentation/routes/usage-and-billing] and its terms forbid use next to a non-Google map (section 04 §3.6). Mapbox allows a sign-up **without a card** with a trial of 10,000 Directions requests a month [V, https://docs.mapbox.com/accounts/guides/signup/]. Whether Mapbox has Lebanese traffic data is [U] until S-TRF-1; if not, the provider stays `none`.
- **Budget guard:** section 04 §3.6.4: one row per call in `private.traffic_api_usage` (no coordinate, no duration); `traffic.monthly_cap` 9,000 (90 % of the trial) and a daily cap; at 80 % only the T−15 call stays on; past the cap the free model is used silently and the console shows a banner.
- **Privacy:** only stop coordinates rounded to 3 decimals are sent, at moments a person starts (publish, stop preview, Start trip), never the live position and never a user ID (critic pass, 04 D4-7); results are never stored (Mapbox Product Terms §2.10.1). Data-inventory row: "the traffic provider receives rounded route points at key moments".

### 9.3 Map tiles
- **Build** (`scripts/tiles-build.sh`, integration pass): **Planetiler** (Apache-2.0) turns the Geofabrik Lebanon PBF (the same file OSRM uses) into `lebanon-<date>.pmtiles` in the **OpenMapTiles schema**, so the `cousj-light` style of section 07 §6 (built from OpenFreeMap **Liberty**, calmed: index S0-21, style D, which replaced the Positron fork on 2 Oct 2026; Liberty uses the same OpenMapTiles schema) works unchanged on our tiles and on the OpenFreeMap fallback. The extract covers all of Lebanon, so the map shows every USJ campus and every member area with no second file. The size is expected in the same range as the Protomaps extract measured by research 04 (≈ 39 MB at z14) [I; measured in spike S-MAP-1]. The file is served from our storage, never hotlinked.
- **Style:** `cousj-light` (section 07 §6), bundled with the app; at runtime its tile, glyph and sprite URLs come from `map.tiles_url`, `map.glyphs_url`, `map.sprite_url` (`pmtiles://https://tiles.<domain>/lebanon-<date>.pmtiles`, glyphs Noto Sans and sprites under `tiles.<domain>/`). English labels first (`name:en`, then `name`), with the language keys kept for French and Arabic later. **Style D (S0-21):** the base is OpenFreeMap Liberty (code BSD-3, design CC BY 4.0, OSM data ODbL) with calmed colours and quiet POIs; the real overrides live in the Step 0 renderer `ui-design/design/tools/map-lab/` (`styles/variants.mjs`, variant D), which moves into the repo at B01 as `design/tools/map-lab/` and gives B14's style build its values (07 §6 owns the build). Our markers (driver start, my pickup, other riders, campus) are MapLibre **symbol layers** above the base labels, so a base label never sits under a pin; their images ship in our sprite next to Liberty's icons [I, checked in B14].
- *As built, Tue 15 Dec 2026 (B14a part 2; ADR 0016):* the build is `tools/tiles/build.ts` (`pnpm tiles:build`, Node 24 like every tool), not `scripts/tiles-build.sh`: Planetiler 0.11.2 by digest on the MD5-checked Geofabrik extract, the Noto Sans glyphs (`openmaptiles/fonts` v2.0) and the `ofm_f384` sprite by SHA-256, into the folder the host serves (`lebanon-<date>.pmtiles`, `fonts/`, `sprites/ofm_f384/`); the archive is refused unless its bounds hold every campus. `--settings https://tiles.<domain>` prints the four `map.*` values.
- *As built, Thu 17 Dec 2026 (B15, RD; ADR 0016 amendment):* the data build runs off the host and reaches it over the deploy SSH key: `deploy.sh mapdata tiles <yyyymmdd> <sha256>` reads one tar on standard input and installs it into `data/tiles/` only if every member is an exact name of a tiles build for that date, the set is complete, the archive is PMTiles v3, the stream is under 256 MiB and the digest matches (runbook step 16). No registry, token or download tool lives on the host. The same sub-command will take the OSRM graph (§9.1) when B15's OSRM build lands.
- **Caddy:** `file_server` with Range support; `Cache-Control: public, max-age=604800, immutable` on the versioned file name (`lebanon-<date>.pmtiles`), and `max-age=300` on `style.json`.
- **Risk and fallback:** MapLibre Native supports `pmtiles://` [V, research 04], but pass-through in the React Native wrapper is **[U]** (a map spike). Fallback: `go-pmtiles serve` (BSD-3) serves `/{z}/{x}/{y}.mvt` behind Caddy, and the style switches to an XYZ source. Emergency fallback: the public OpenFreeMap tiles (same schema), selected with `map.tiles_source = 'openfreemap'` without an app update (no SLA; for the demo only).
- **Attribution** is always visible, above the map sheet: "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" (S0-21; it replaces the earlier "© OpenMapTiles · © OpenStreetMap contributors"), and About/Credits (M66b) adds "Map style adapted from OSM Liberty (CC BY 4.0)".
- Refreshed quarterly, same blue/green idea as OSRM.

---

## 10. Push notifications

### 10.1 Chain
`private.emit()` (section 03 §1.7) inserts `notifications` (the inbox) and `notification_outbox` → an `AFTER INSERT` trigger calls `pg_net` → Edge Function **`notify-dispatch`** (internal secret) claims due rows through a `svc` RPC → sends to Expo Push in batches of ≤ 100 with at most 6 parallel connections [V] → stores ticket IDs → a pg_cron sweep every minute retries failures with exponential backoff (HTTP 429 or 5xx) [V] and, 15 minutes after sending, checks receipts [V]. `DeviceNotRegistered` deletes the `push_tokens` row [V]. The one-minute sweep also catches any wake-up that `pg_net` missed (PLAN F5).

`PushProvider` interface (in `packages/push`): `send(batch) → tickets`, `receipts(ids)`. Implementations: `ExpoPushProvider` (built) and `DirectFcmApnsProvider` (documented migration path using native tokens from `getDevicePushTokenAsync` [V, research 04 §6.1]; built only if USJ asks). CI uses `FakePushProvider`. *Amended Fri 13 Nov 2026 (B13b): `packages/push` also holds the fake Expo Push server (`…/push/send`, `…/push/getReceipts`, scripted 429, 5xx, error tickets, DeviceNotRegistered and a lost response), which the Deno tests and the end-to-end suite (`tools/push/dispatch.int.test.ts`) use; `ExpoPushProvider` reaches only `EXPO_PUSH_URL` (§6). A message is `{to, body, data: {type, id, url?}, priority}`: `body` is the generic `push.*` text (no title), `id` the inbox row's uuid, `url` its deep link. A row is sent when at least one of its tokens got an ok ticket, so a retry never pushes twice to a device that has it; otherwise it is retried when any failure was retryable (network, 429, 5xx, `MessageRateExceeded`), else dead.*

**Platform-imposed (added Wed 7 Oct 2026, ADD-TECH):** on stock phones, remote push has no open-source substitute: iOS delivers only through Apple's APNs and Android through Google's FCM. Expo's relay is the one replaceable link. Its exit is `DirectFcmApnsProvider` above (FCM HTTP v1 and APNs token authentication, sent from `notify-dispatch`; the keys then move from EAS to USJ's server `.env`), described in DG chapter 08. It stays **documented, not built**: the addendum encourages open source and does not require it, and the in-app inbox works with no push at all (§14.6). Each of these services is listed in §3.1 for the DPO's approval (e-mail 2, question 3; 08 §20.6).
Payloads carry generic text keys only (for example "You have a new message") plus `data: {type, id, url?}` for the deep link (08 §15.7). They never include names, places or message text (APP-CONCEPT §2). *Amended Tue 1 Dec 2026 (B25): it said `data: {type, id}`, which the amendment of Fri 13 Nov 2026 above had already outdated; `notify-dispatch` also sends `url`.*

### 10.2 What works with and without an Apple account
| Capability | Android | iOS **without** an Apple team (branch B) | iOS with USJ's Apple team (branch A) |
|---|---|---|---|
| Install on a device | Yes (development and staging APKs) | **No.** Physical iPhones need a paid account for cloud-signed builds [V, research 03 §2.1] | TestFlight |
| Remote push on a device | Yes: Expo → FCM (free) | No (APNs needs the paid program [V]) | Yes: Expo → APNs, key in EAS |
| Push on the iOS simulator | — | **Simulated only:** `xcrun simctl push <device> app.cousj.staging payload.apns` in the Codemagic lane proves the handler, the banner and the deep link [I] | Same, plus real APNs to the device |
| In-app inbox (Realtime + REST) | Yes | **Yes** (simulator) | Yes |
| Local notifications (T−15 backup) | Yes | Yes (simulator) | Yes |
| Push costs | "No cost" through Expo, 600 notifications a second per project [V, https://docs.expo.dev/push-notifications/faq/] | — | same |

### 10.3 Accounts and credentials per environment
- **Expo:** one Expo project `cousj` under the project account (the app variants of §7.3 share it; `extra.eas.projectId`). Enhanced push security is turned **on**, so a request without `EXPO_ACCESS_TOKEN` is refused [V].
- **Firebase:** one project `cousj-nonprod` with two Android apps (`app.cousj.dev`, `app.cousj.staging`). Its FCM V1 service-account key is uploaded to EAS credentials, never stored on our servers. `google-services.json` is not secret [I], but it is git-ignored, and a fixture copy exists for CI. *As built Tue 15 Dec 2026 (B13c prep):* `app.config.ts` takes the file's path from `GOOGLE_SERVICES_JSON` (an EAS file variable; a path outside the repository for a local build) in the development and staging profiles only; e2e and production never take one. No fixture copy is committed: the config test writes a throwaway one.
- **Production:** USJ creates its own Expo organisation, Firebase project and Apple push key at adoption (PLAN Q-F5); nothing student-owned stays in the production path.
- Push-token registration asks for `POST_NOTIFICATIONS` in context, not at first launch (Android 13+) [V, research 04 §6.2].

---

## 11. Storage buckets

Every bucket is **private** (`public = false`). Access goes through RLS on `storage.objects` plus short-lived signed URLs. There are no public buckets and no photos in chat (APP-CONCEPT §2).

| Bucket | Step | Path pattern | Max size / MIME | Write | Read | Retention |
|---|---|---|---|---|---|---|
| `avatars` | extra 1 | `{user_id}/{object_uuid}.jpg` | 2 MB; `image/jpeg` only (the one format the app sends) | **`media-upload` only** (service role, after its checks; no client write policy on `storage.objects`, 08 §6.9) | Owner; members who share a ride context with the owner (the security section writes the policy, using the same helper as profile visibility); moderators on an open report. Delivered by `get-media-url` as **signed URLs valid 10 minutes**, resized by imgproxy (256 px and 64 px) | The old object is deleted when the photo changes; everything is deleted with the account |
| `exports` | core (privacy centre) | `{user_id}/{export_id}.zip` | 20 MB; `application/zip` | Service role only (`export-my-data`) | Owner only, signed URL **15 min** | Deleted 24 h after creation (*as built Tue 22 Dec 2026, B43 part 7:* by the Edge Function `export-sweep`, woken hourly by pg_cron, 02 §10.1; a SQL DELETE on `storage.objects` is refused) |
| `fuel-snapshots` | extra 3 | `{source}/{yyyy-mm-dd}/{sha256}.html` | 2 MB; `text/html`, `application/vnd.ms-excel` | Service role only (`fuel-price-fetch`) | Nobody (no console download, Sat 26 Dec 2026) | 13 months, by `fuel-price-fetch` |

- **One photo path (amended Wed 7 Oct 2026, ADD-SEC-RECON; this file's earlier WebP format, owner-write path and 1-hour URLs are withdrawn: 02, 05 and 08 already said JPEG, `media-upload` and 10 minutes, and as written every upload would have been refused):** the app crops the photo, resizes it to 512 × 512 and re-encodes it to JPEG (quality 0.8) with `expo-image-manipulator`, which strips EXIF and GPS data (05 M45). It sends it to the Edge Function `media-upload` as `multipart/form-data` with one file part that has a filename (`avatar.jpg`, `image/jpeg`), the body form that WAFs treat as a file upload (§7.4). The function accepts JPEG only, checked by magic bytes, re-encodes it and writes `{user_id}/{uuid}.jpg` (08 §6.9, 02 §7.3). Reads go through `get-media-url` with **10-minute** signed URLs: a URL copied out of the app or caught in a log stops working within minutes, and a member who leaves the ride context loses access as fast; the app caches each image under its object path (`expo-image` `cacheKey`), so the short lifetime costs no extra download [I]. The bucket's own limits (2 MB, `image/jpeg`) stay as a second check [I].
- **No vehicle photos in v1:** extra 1 stores car details as text (model, colour, plate). A `vehicle-photos` bucket would only come if the UI design asks for one.
- *Amended Tue 15 Dec 2026 (B56, the X1 design pass, `docs/design/review-log.md` X1-8 to X1-10):* one stored 512 px size, served as is (X1 uses no imgproxy rendition; B58a records whether the stack still needs imgproxy); `media-upload` refuses more than 1024 px a side, progressive and CMYK JPEGs, and deletes the replaced object through the Storage API; removal queues the delete, and a nightly sweep is the safety net.
- **Backend:** the file system of the Storage container (`data/storage/`), included in the backups (§13), except the `exports` bucket (§13.1). An S3-compatible backend (MinIO/RustFS) is an upstream option [V, `.env.example`] if STI prefers object storage.

---

## 12. Realtime configuration

- **Private channels only.** The self-hosted Realtime tenant has a `private_only` field whose default is **false** [V, `lib/realtime/api/tenant.ex`]. `deploy.sh` sets it to **true** for the tenant and installs a trigger that keeps it true across every restart of Realtime (§5.4.5, note as built), and preflight and `smoke.sh` check it. Acceptance: a client that joins without `private: true` receives nothing.
- **Tenant limits.** Upstream's self-hosted defaults mirror the Free plan: `TENANT_MAX_CONCURRENT_USERS=200`, `TENANT_MAX_EVENTS_PER_SECOND=100`, `TENANT_MAX_JOINS_PER_SECOND=100`, `TENANT_MAX_BYTES_PER_SECOND=100000`, `TENANT_MAX_CHANNELS_PER_CLIENT=100`; the listener's `MAX_CONNECTIONS` is 1,000 [V, `config/runtime.exs`]. They apply when the tenant is created [I]; an existing tenant is updated by `deploy.sh` [I, checked in the Realtime step].

| Setting | staging | production pilot | production campus-wide |
|---|---|---|---|
| `max_concurrent_users` | 500 | 2,000 | 5,000 |
| `max_events_per_second` | 200 | 500 | 1,000 |
| `max_joins_per_second` | 100 | 200 | 500 |
| `max_bytes_per_second` | 200,000 | 500,000 | 1,000,000 |
| Listener `MAX_CONNECTIONS` | 1,000 | 5,000 | 10,000 |

- **As built (Wed 2 Dec 2026), the `max_joins_per_second` row:** Realtime ≥ v2.177.1 ignores it (#2651); B16 must choose a replacement control (edge limits on the Realtime route, or the socket_join_limit flag) — waits for the student, since it changes a security control. The row above stays as designed; `tools/realtime/tenant.ts` still writes the value, which no longer limits anything (Realtime v2.177.1 came with the Supabase CLI 3.4.0; ADR 0001; decisions log, Wed 2 Dec 2026).

- **JWT expiry:** 3,600 s. The app calls `realtime.setAuth()` after every token refresh, so long sessions survive (PLAN F14). Revoking access instantly means changing the topic (research 09 §3.2).
- **Log level** `error` in staging and production, because whether Realtime logs payloads is [U] (research 09 §3.5).
- **Chat** uses Broadcast from the database (rows stored ≈ 3 days in `realtime.messages`, acceptable for chat). **Positions (live location, core since S0-58) never use Broadcast from the database**, only client broadcasts, which are not stored [V, research 09 §3.1].
- **Protocol version** (added Wed 7 Oct 2026, ADD-SEC). The app pins the Realtime protocol version it speaks, so a WAF rule can name the frame types: `vsn=1.0.0` uses text frames with JSON only; `vsn=2.0.0` adds binary frames for broadcast [V, https://supabase.com/docs/guides/realtime/protocol]. Default: `1.0.0`, set explicitly with `createClient(url, key, { realtime: { vsn: '1.0.0' } })`. Current realtime-js defaults to `2.0.0` (`DEFAULT_VSN = VSN_2_0_0`) and exposes the `vsn` option [V, https://raw.githubusercontent.com/supabase/supabase-js/master/packages/core/realtime-js/src/lib/constants.ts and `src/RealtimeClient.ts`]; only the server falls back to `1.0.0` when the URL carries no `vsn` [V, https://supabase.com/docs/guides/realtime/protocol]. B12 checks that the pinned realtime-js still has the option (amended Wed 7 Oct 2026, verifier fix: the option was marked [U] and the client's 2.0.0 default was not stated); if the pinned client speaks only 2.0.0, the integration sheet (§7.4) says "text and binary frames". The heartbeat stays at 25 s.

---

## 13. Backups and restore

### 13.1 What is backed up
| Item | staging | production |
|---|---|---|
| Postgres (app DB) | Nightly 02:30 Beirut on option (a), Oracle (only if Azure, on option (b): 20:30 UTC, inside its 05:00–21:00 UTC window: 22:30 Beirut in winter time, §5.4.1): `pg_dump -Fc` + `pg_dumpall --globals-only`, run inside the DB container | **Continuous WAL archiving with WAL-G** (`archive_timeout = 300 s` → RPO ≤ 5 min) + a nightly base backup + a nightly logical dump. The Supabase Postgres 17 image already carries a WAL-G config hook and user [V, `Dockerfile-17`]; whether the binary is included is checked in the backup step [I] |
| Storage files | Nightly `restic` snapshot of `data/storage/`, without the `exports` bucket (*amended Wed 23 Dec 2026, B17:* an export is deleted after 24 h, §11, and a snapshot is kept about 28 days) | Same, or the object store's own versioning |
| Config | `.env` is **not** backed up by the job (it is in the password manager); the compose, Caddyfile and realm file are in git | STI's vault |
| Uptime Kuma | Not backed up (rebuildable) (*amended Fri 18 Dec 2026, ADR 0017: GlitchTip is not run*) | STI's choice |
| Keycloak | In git (the realm file) | — |
| Never | Live positions (never stored), secrets, TLS private keys (reissued) | same |

- **Encryption and destination:** restic (AES-256, repository password in two places) to Azure Blob `cousj-backups/staging` on the student credit (cool LRS, $0.01 per GB a month [V]; < 5 GB expected [I]). A different provider from the Oracle host (option a) keeps the copy truly off-site; with Oracle hosting, the credit pays only these cents and lasts its 12 months [I]. Only if Azure hosts staging (option b) does the credit also pay the VM; a used-up credit disables the Blob account too [V], so then, before the forecast end, the repository is copied (`restic copy`) to a free target: Oracle's Always Free Object Storage (20 GB [V]) through its S3-compatible API if an Oracle account exists [I, checked in B17], else the student's PC [I]. If the Azure sign-up fails altogether (OQ-5) while Oracle hosts staging, the repository starts on that same free target, Oracle's Object Storage: it is off the host but on the same provider, so a weekly `restic copy` to the student's PC keeps a copy with a second party [I] (verifier fix, 28 Sep 2026). Production goes to a USJ target on another site (STI).
- **Retention:** 7 daily and 4 weekly snapshots, about 28 days (`restic forget --prune`; no monthly snapshots, student 17 Dec 2026) in staging; 30 days of PITR plus 12 monthly logical dumps in production, set with USJ's legal service (Law 81 Art. 90 retention statement).
- **Deletions and backups:** an account deleted today still exists in older backups until they rotate out (≤ 30 days in staging, and the production period stated in the privacy notice). `restore.sh` replays erasures: after a restore it re-runs the account deletion for every `audit_log` entry `account.deleted` newer than the backup timestamp. The domain design owns that deletion routine.
- **USJ's backup tapes (added Wed 7 Oct 2026, ADD-SEC-DP):** USJ keeps backup tapes 5 years and does not purge single records from them [V, https://usj.edu.lb/ar/pdf/PolitiqueConservation.pdf]. Default: the CoUSJ production VM stays out of that tape rotation, and its only backups are the ones above. If STI puts it on the tapes anyway, 08 §20.14 gives the handling (the notice wording, the erasure replay, the DPO told). Asked of STI at go-live (index OQ-DP-1).

### 13.2 Scripts
| Script | Does |
|---|---|
| `scripts/backup.sh [--pre-deploy]` | Dump → verify with `pg_restore --list` → `restic backup` → `restic check --read-data-subset=5%` weekly → writes a `backup_ok` timestamp read by `ops-health` |
| `scripts/restore.sh <snapshot> [--target <compose project>]` | Restores into a **new** compose project (never over the running one without `--force-in-place`, which asks twice), replays erasures, runs `smoke.sh` |
| `scripts/restore-drill.sh` | Monthly on staging, and weekly in CI's `compose-smoke`: restore the latest snapshot into a throwaway project → pgTAP subset + row-count checks against the dump's manifest → tear down → record the duration (the RTO evidence) |

- *As built, Thu 17 Dec 2026 (B17 part 1, ADR 0021):* the three scripts exist as `backup.sh` (no `--pre-deploy` yet), `restore.sh <snapshot|latest> [--db restore_<name> | --live]` and `restore-drill.sh`. `restore.sh` restores into a new scratch **database** beside the live one (the host has no room for a second compose project), and `--live` recreates the live database after a typed phrase and a dump of it. The drill checks the migrations, the manifest's row-count ranges and two of `smoke.sh`'s database checks. Retention is 7 daily and 4 weekly snapshots (about 28 days), so the 30 days above hold; the first draft kept 3 monthly snapshots too and the student had them dropped (17 Dec 2026). `restore.sh <snapshot> --storage [--live]` restores the storage files (a new folder beside the live one, or swapped in after a typed phrase; the snapshot's roles file is copied aside, never applied; ADR 0021 item 7). Not built yet: the replay of account deletions, `--target <compose project>`, the weekly CI run of the drill, `ops-health`'s read of `backup_ok`.

### 13.3 Targets
| | staging | production |
|---|---|---|
| RPO | 24 h (nightly) + pre-deploy dump | ≤ 5 min |
| RTO | ≤ 2 h (rebuild the free host from the DG + restore; the DuckDNS name and the issuer are unchanged, §5.6.3) | ≤ 4 h |
| Proven by | the monthly drill + the DG rehearsal (a full host rebuild) | a quarterly PITR drill (STI) |

---

## 14. Observability (no PII)

### 14.1 Logging rules
| Source | Setting | Why |
|---|---|---|
| Caddy | §7.2 filter: masked IPs (/16 and /32), no query strings, no auth headers | IPs and OAuth codes are personal or secret data |
| PostgREST | `PGRST_LOG_LEVEL=error` | At `info` it logs every request line [I] |
| GoTrue | `GOTRUE_LOG_LEVEL=error` (amended Thu 24 Dec 2026, B50; `compose-guard` keeps it at `error`: at `warn` the 4xx line of a refused sign-in still names the member; a small known limit is tracked privately); our own security events go to `audit_log` with a user UUID only | GoTrue also writes `auth.audit_log_entries`, which holds the client IP of sign-in events [I]: a retention job keeps 30 days, and the data inventory lists it |
| Postgres | `log_min_duration_statement = 1000`, **`log_parameter_max_length = 0`**, **`log_parameter_max_length_on_error = 0`**, `log_statement = 'ddl'`; `pg_stat_statements` for slow queries (it normalises constants) | Without the two parameter settings, slow-query and error lines print bind values, such as coordinates and names [I, Postgres documentation behaviour] |
| Realtime | `error` | §12 |
| Edge Functions | A shared `log()` helper that accepts only allow-listed fields (`fn`, `event`, `entity_id`, `status`, `duration_ms`, `user_id`); a Semgrep rule bans `console.log` of a request or a body | Research 09 §3.5 |
| OSRM | No public route, no access log | Coordinates sit in its URL paths |
| Supabase analytics (Logflare + Vector) | **Off**: not in upstream's default configuration [V] | Memory, and one fewer log store |
| Retention | Docker logs ≈ 14 days (rotation); Caddy 14 days (`roll_keep_for 336h`) | Minimisation; stated in the data inventory |

*As built, Thu 24 Dec 2026 (B58, review-log X1-15: no photo path or signed link in any log):* Caddy also cuts
everything after `/avatars/` from the logged path; Envoy runs with upstream's listeners less their access log
(`infra/envoy/lds.template.yaml`, since its line held whole paths and queries, and Caddy is the only way in); Storage
logs at `fatal`, because it writes a refused request's path at `warn` and above; Storage's image renditions are off
(none is used, X1-8), since imgproxy logs the object's path.

### 14.2 What a log line may contain
A user UUID (pseudonymous), an entity ID, an event name, a status and a duration. **Never:** a name, an e-mail, a phone number, coordinates, a message text, a token, a full IP address or a query string. A CI grep test runs the E2E suite against a local stack and fails if any log line matches an e-mail, a JWT, `lat=` or `lng=`, or a coordinate pattern of Lebanon: latitudes `3[34]\.\d{4,}` and longitudes `3[56]\.\d{4,}` (widened by the campus update of 2 Oct 2026: Ras Maska lies at 34.40° N and the Bekaa reaches past 36° E, so the earlier `33\.` / `35\.` patterns would miss them).

### 14.3 Error tracking: none
- *Amended Fri 18 Dec 2026 (ADR 0017, decided by the student on Tue 15 Dec 2026):* **no error-tracking server is run and no error-reporting SDK ships** (GlitchTip and Sentry are out). The app, the console and the Edge Functions send no error event to any host, in any environment, so there is no DSN, no source-map upload, no event scrubbing and no retention setting to keep.
- What replaces it: the server-side checks of §14.4 (`ops-health` and the watchdog probe), the Docker and Caddy logs under the no-PII rules of §14.1, and the member's own "report a problem" path. A crash on a device is seen only when the member or a tester reports it.

### 14.4 Uptime: the watchdog probe
**Default (free hosting, student answer 28 Sep 2026):** the scheduled GitHub Actions workflow `uptime-probe` runs the monitors below from GitHub's runners, a second provider, every 2 hours: 24/7 on option (a), Oracle (12 runs a day); only if Azure, inside option (b)'s up hours (07:00–23:00 Beirut, 8 runs) until G-FREEZE, then 24/7 like (a) (hosting order of 28 Sep 2026; wording made unambiguous by the verifier, 28 Sep 2026). The certificate check, and on option (a) the idle-margin check of §5.4.6, run in the first run of the day. A failed run e-mails the student through GitHub's workflow notifications [I]. Each run is one job of about a minute, billed as a whole minute: ≈ 360 Linux minutes a month on (a) (≈ 240 on (b)), plus ≈ 60 for `staging-power` only if Azure (09 §5.10 adds them to the budget; the first lever if minutes run short is a 4-hour interval) [I]. **Uptime Kuma** (same monitors, finer intervals, a status page) is optional: on one of Azure for Students' free-hours 1 GB VMs, but its public IPv4 (≈ US$3.65 a month) comes out of the credit, so it is used only if the credit plan allows. On option (a), Oracle's own Monitoring alarms (§5.4.6) add a second, provider-side view at no cost.

| Monitor | Check | Interval (Uptime Kuma, if used) |
|---|---|---|
| API gateway | `GET https://api.<d>/auth/v1/health` → 200 | 60 s |
| Edge health (keyless; added Wed 7 Oct 2026, ADD-SEC) | `GET https://api.<d>/healthz` → 200 with no key (§7.2); also the health URL for a WAF pool monitor (§7.4) | 60 s |
| REST | `GET https://api.<d>/rest/v1/` with the publishable key → 200 | 60 s |
| Realtime | WebSocket connect to `wss://api.<d>/realtime/v1/websocket?apikey=…&vsn=1.0.0` | 120 s |
| `ops-health` | `GET https://api.<d>/functions/v1/ops-health` with header `x-ops-token` → JSON keyword `"ok":true` | 60 s |
| Tiles | `HEAD https://tiles.<d>/style.json` → 200 | 300 s |
| Console, www, idp | `GET` → 200 | 300 s |
| Certificates | expiry < 14 days → alert | daily |
| Idle margin (option a only, §5.4.6) | `ops-health` `checks.idle_margin.ok` is true (host memory in use ≥ the floor, 30 % by default, over the last 24 h) → else the run fails | daily |

The probe needs no VM, so an Azure quota or region refusal no longer affects monitoring.

### 14.5 `ops-health` (Edge Function, no PII)
It returns `{ok, env, version, checks: {db, osrm, outbox_lag_s, outbox_failed_24h, cron_failed_24h, cron_stale, backup_age_h, idle_margin {mem_min_24h_pct, ok} (option a, Oracle), fuel_table_age_d (extra 3), wallet_invariants (extra 6)}}` (`idle_margin` is informational, §5.4.6; hosting order of 28 Sep 2026). It reads the `cron.job_run_details` status, the last successful `job_runs` row per job, the oldest pending `notification_outbox` row and the backup timestamp. Thresholds turn `ok` false: outbox lag > 300 s, any failed cron run in 24 h, a job with no success for three of its periods (`cron_stale`, 03 §6; this replaces Uptime Kuma's job heartbeats now that Uptime Kuma is optional, verifier fix 28 Sep 2026), backup age > 26 h, OSRM not answering the golden route, and disk use > 80% (reported by the backup job). `idle_margin` never turns `ok` false: only the probe's first daily run reads it (§14.4).

- **Note as built (Tue 15 Dec 2026, B16a part 4):** `ops-health` answers `GET` (and `HEAD`) only, 200 when `ok`, 503 when not, with `Cache-Control: no-store`; `x-ops-token` is compared in constant time, and with no token set (or one under 32 characters) it answers 503 `not_configured`. Its numbers come from `svc.ops_health(p_now)` (03 §4); a job with no success yet counts as stale. `version` is the commit `deploy.sh` runs (`COUSJ_RELEASE`), and `smoke.sh` checks it and `checks.db` after each deploy, and that the function refuses a call without the token, not `ok` (a new database's jobs have not run yet); the compose environment (`APP_ENV`, `COUSJ_RELEASE`), the release name in the host scripts' compose calls and `smoke.sh`'s check are part 4b, and `preflight.sh` refuses an empty `OPS_HEALTH_TOKEN`. **Note as built (Fri 18 Dec 2026, B17):** the backup job leaves two files in `$COUSJ_DATA_DIR/status` (`backup_ok`, a copy of its success time; `disk`, a time and the percentage of the data disk in use, written at the start of every run and again at the end), which the functions container mounts read-only at `COUSJ_STATUS_DIR`; the backups folder, which holds database dumps, is never mounted. With that folder set, `backup_age_h` (hours, one decimal) turns `ok` false above 26 and `disk_used_pct` above 80, and a file that is missing, unreadable or (the disk figure) older than 48 hours is **not fresh**, never a pass: `ok` is false, so a host that has not yet made its first backup shows red until it does. `backup_fresh` and `disk_ok` are booleans beside the numbers so the probe's alert can name the check. With no folder set (local, CI) all four are `null`. UNVERIFIED until B16c boots it: whether the edge runtime lets a function read `/home/deno/status`; if it does not, every read fails, which reads as not fresh (the watchdog stays red, never a false pass), and the fix is a runtime option or another way to hand the two values over. `osrm` is `true` when `OSRM_URL` is set and OSRM answers one short route of a plausible length (a liveness check; the golden routes of 04 §3.9 stay in CI), `false` when it does not, and `null` when OSRM is not deployed; on the staging host it stays `null` until B15's compose brings the service and passes `OSRM_URL`. Earlier, `backup_age_h`, `disk_used_pct` and `osrm` were `null` and did not turn `ok` false; `idle_margin` is Oracle-only and the staging host is not on Oracle (ADR 0017). `outbox_failed_24h` counts the push rows created in the last 24 hours that gave up (`dead`; the outbox keeps no time of death) and is reported, not a threshold. A pg_cron job must write `private.job_runs` under its own name, or it shows as stale.
- **Note as built (Mon 28 Dec 2026, issue 1353):** the self-hosted runtime does not let a function read a mounted file (shown on the pinned image: the read fails with "path not found" although the container has the file), so on staging `backup_fresh` and `disk_ok` were always false. The backup job now also writes the two facts to `private.host_status` from the host's database session, `svc.ops_health` returns them as `host`, and `ops-health` takes them first, the files only for a runtime that can read them. `COUSJ_STATUS_DIR` still says that the host is monitored. When neither source has anything, the answer also holds `host_status: false`, so it is told apart from an old backup. The other fix considered, the router reading the files, would fork upstream's pinned router (01 §5.4.4). A disk report from the database older than 26 h counts as unknown, since the job reports on every run.

### 14.6 Alerts and degradation
| Failure | What users see | Alert |
|---|---|---|
| OSRM down | Distances labelled "estimated"; publishing still works | `ops-health` |
| Traffic provider quota or outage | ETAs from the free model (OSRM × `eta.tod_factors`); nothing visible except the console banner | Console banner |
| Expo Push down | Notifications still appear in the in-app inbox; pushes retry | Outbox lag |
| Realtime disconnect | The app reconnects with backoff and refetches the screen's data | None (no error-tracking server, §14.3) |
| Tiles host down | Cached tiles (MapLibre ambient cache) + a remote switch to the fallback style | Watchdog probe |
| IdP down | Sign-in fails with "USJ sign-in is unavailable, try again later"; existing sessions keep working | Watchdog probe (idp, staging) |
| Backup missed | Nothing visible | `ops-health` → watchdog probe |

Alert channel: the watchdog probe (GitHub's failed-workflow e-mail; Uptime Kuma if used) notifies the project account address (the student's USJ address) by e-mail (OQ-6).

---

## 15. Scaling notes (~15,000 accounts)

### 15.1 Load model [I, for the k6 test in the polish phase]
| Quantity | Assumption | Value |
|---|---|---|
| Population | Rector's report 2024-25 [V, research 07 B.1 #7] | 14,772 → design target **15,000 accounts** |
| Daily active members | 20% | **3,000 DAU** |
| Morning peak | 60% of to-campus activity (all campuses together) inside 06:45–08:15 | ≈ 1,800 active members in 90 min |
| API requests at peak | 30 requests per session | ≈ 10 req/s average, bursts of **100 req/s** |
| Car trips a day | 3,000 ÷ 2.5 people per car | ≈ 1,200 |
| Realtime connections at peak | members on chat or trip screens (≈ 15%) + live sessions (up to 400 trips × 4) | ≈ 450 + 1,600 → **≈ 2,000** |
| Realtime messages at peak (live location, core since S0-58) | 400 drivers × 1 position every 10 s × fan-out 3 (the morning to-campus peak; from-campus sharing, required since S0-58, adds an evening load no larger) | ≈ **160 msg/s** |
| Push | T−60 + T−15 reminders + events | ≈ 8,000 a day; ≈ 600 in the busiest minute |
| OSRM | 1 `/table` per search + ≤ 10 detour `/route` calls + 1 route per publish | ≈ 50–200 calls/s at peak |
| Database growth | trips, bookings, messages (30-day purge), ledger | < 5 GB a year |

### 15.2 Where the limits are
- **Postgres:** trivial volume. The real risk is slow PostGIS matching, so search RPCs must be index-only where possible, with `EXPLAIN ANALYZE` evidence in the docs (research 03 §5.4). Start vertical (8 vCPU / 32 GB), and add a read replica only if search p95 degrades.
- **Connections:** PostgREST, GoTrue, Storage and Realtime share Postgres's `max_connections` (100 in the image [I]). Keep PostgREST's pool small (10–20), and let Supavisor handle any external client. *As built (Thu 24 Dec 2026, B101):* PostgREST closes a pooled connection after 30 s idle, and on the local stack (PostgREST v16.6; staging runs v14.18, not yet measured there) a new connection cost 20 searches at once 187 to 265 ms each against 20 to 50 ms with the connections kept; staging showed about 80 ms more for one search after 90 s idle. The compose override therefore sets `PGRST_DB_POOL_MAX_IDLETIME=1800` for `rest` (PostgREST retires every connection after 1800 s anyway): the pool stays open, at most its 10 idle backends. Kept connections have two consequences: `deploy.sh` restarts `rest` after the stack comes up (a release's own db folder recreates `db`, and the old connections would be dead at the smoke test), and a session keeps the `alter database ... set` values of its start, so after a manual change of such a setting (`app.staff_mfa_required`, `app.env`) run `sudo docker compose --project-name cousj --env-file /opt/cousj/.env -f /opt/cousj/current/infra/compose/docker-compose.yml restart rest` (the runbook `docs/runbooks/staging-host.md`, Verification). A database restart outside a deploy needs the same restart. Not shown: that this removes the 2.06 s search of the second staging run, or the Edge Function's own cold start after idle. Delete the line to go back to 30 s.
- **Realtime:** the component to watch. RLS on channel joins costs a query per join [V, research 03 §3.2], so topic policies must stay simple (research 09 §3.2). The tenant limits of §12 must be raised in production (the defaults would cap us at 200 users). Realtime is Elixir and can cluster across nodes [I].
- **Stateless services** (PostgREST, GoTrue, Storage, Functions) scale by adding replicas behind Envoy.
- **Expo Push:** 600 a second per project [V], ≈ 60× the busiest minute's need.
- **OSRM:** a Lebanon-sized MLD graph answers in milliseconds [I]; one instance per app VM is enough, and curated-place routes are cached (PLAN F6): every active place to and from every active campus, pinned in `private.route_cache` (02 §6.2.4), so with 9 campuses and ≈ 50 seed places (02 §14.4) that is about 900 routes, built in seconds [I]. The search index is per campus and direction (02, `trips (campus_id, direction, departure_at)`), so more campuses do not slow one campus's search.
- **Traffic provider (Mapbox, if enabled):** the card-free trial's 10,000 requests a month (guard at 9,000) cover the pilot (≈ 60 trips a day × 3 calls × 22 days ≈ 4,000) but not campus-wide use (≈ 80,000 a month); 100,000 a month are free once a card is added [V, section 04]. Past the cap the guard falls back to the free model. Adding a card is STI's choice (04 OQ4-2), justified in the cost table.
- **Tiles:** ≈ 5 MB per new member, then cached. 15k members ≈ 75 GB a month at worst, small for USJ's network (production). Staging's fictitious traffic is a few GB a month [I], inside Oracle's 10 TB egress [V] and cents on the Azure credit [I].

### 15.3 Scale-out path (documented, not built)
1. The pilot runs on one VM (§5.5).
2. Move Postgres to VM-B (TLS `verify-full` or WireGuard between VMs).
3. Run 2+ replicas of the stateless services behind STI's load balancer; cluster Realtime.
4. Add a Postgres read replica for search if needed.
5. Add a CDN or cache in front of `tiles.*` if USJ's bandwidth is a concern.

The load-test acceptance targets: search RPC p95 < 300 ms, publish p95 < 500 ms, Realtime join < 1 s, 0 HTTP 5xx, at 100 req/s plus 2,000 Realtime connections, on the pilot VM size.

---

## 16. Build lanes: Android and iOS (the verified free tiers, (c))

| Lane | Free tier (verified 27 Sep 2026) | Used for |
|---|---|---|
| **Local Gradle** (Windows) | Unlimited | Android dev builds on the emulator and the borrowed phone |
| **Codemagic**, personal account | "250 free minutes per month on macOS M2 machines on a personal account" (500 when read on 21 Sep 2026); "Free minutes aren't available on a Team"; $0.095/min beyond; no card needed for the personal free tier [V, https://docs.codemagic.io/billing/pricing/ , read 21 Dec 2026] | **Primary iOS lane:** `expo prebuild -p ios` → `xcodebuild -sdk iphonesimulator` (no signing) → boot a simulator → Maestro flows against staging → `xcrun simctl io booted recordVideo` → artifacts (the `.app` and an MP4 tagged with the commit SHA). About 35 minutes a run [I, measure the first run] |
| **EAS Build**, Free plan | "15 Android and 15 iOS builds" a month, low-priority queue, 45-minute timeout, 1 concurrency, 60 CI/CD workflow minutes; **Maestro jobs not on Free** [V, https://expo.dev/pricing]. iOS simulator builds need no Apple Developer account (`"ios": {"simulator": true}`) [V, https://docs.expo.dev/build-reference/simulators/] | **Backup iOS build** (build only; it cannot run Maestro for free); Android preview APKs for testers |
| **GitHub Actions `macos-26`** | $0.062 a minute on private repos; GitHub Pro includes 3,000 minutes [V, https://docs.github.com/en/billing/concepts/product-billing/github-actions]. Whether macOS minutes draw on the included minutes, and at what rate, is **[U]**. Standard runners are free on public repos [V] | Third option; measured once in the iOS-lane step |

- **Xcode pin:** Xcode 26.x (≥ 26.4, the minimum for Expo SDK 56+). Xcode 27 only with `ios.enableSceneSupport` on `expo` ≥ 57.0.23 (AUDIT #25). The lane asserts `xcodebuild -version` at its start.
- **Known trap F3:** the `ASWebAuthenticationSession` consent alert may block Maestro. The order of fixes is (a) let Maestro tap it, (b) `preferEphemeralSession` in the `e2e` build profile, (c) an e2e-only sign-in bootstrap that a CI check proves is absent from release bundles.
- **EAS build profiles** (section 05 §18 owns them): `development` (dev client), `e2e` (staging backend, iOS simulator), `staging` (staging backend, internal APK), `production` (production IDs; built only in USJ's accounts). The app's `APP_ENV` takes the profile name; the servers' `APP_ENV` keeps `local`, `ci`, `staging`, `production` (09 OQ-3).
- **No OTA updates in production** (research 07 B.2: EAS Update code signing is paid). `app.min_version` in the public config forces an update screen instead.
- **Platform-imposed (added Wed 7 Oct 2026, ADD-TECH):** an iOS build needs Apple's Xcode on macOS, whichever CI service runs it, so Codemagic, EAS Build and GitHub `macos-26` are interchangeable conveniences: any Mac with Xcode builds the same project (`npx expo prebuild -p ios`, then an Xcode archive under USJ's Apple team). Android needs none of them: local Gradle (`npx expo prebuild -p android`, then `./gradlew bundleRelease`, signed with USJ's upload key) is already the default lane [I]. Both paths are written in DG chapter 08 (09 §9.2); their status in §3.1 is "documented".

---

## 17. Cost table

**Free options only** (the student's answer of Mon 28 Sep 2026): the competition costs **$0 out of pocket**; no paid server, no bought domain. The only euro figure left is §17.2's reference price (about 1.17 US$ per € [I, approximate]).

**Openness (added Wed 7 Oct 2026, ADD-TECH):** "$0" answers the brief's cost rule, not the addendum's open-source encouragement. Which item is open source, which is a free proprietary service and which is paid, with each one's exit path, is in §3.1.

### 17.1 Competition period (staging from B16 through Sun 28 Feb 2027)
| Item | Unit price (source) | Months / units | Out of pocket | Justification (brief C-08/C-09) |
|---|---|---|---|---|
| Staging host as built (Tue 15 Dec 2026, ADR 0017): Google Cloud free trial, `e2-standard-2` (x86_64, 2 vCPU / 8 GB), 50 GB disk, `europe-west1-b` | ≈ US$59 a month, drawn from the US$300 trial credit [I, the student's estimate] | from B16 through 28 Feb 2027 | **$0** (the trial is never upgraded, so nothing is billed) | Holds the full profile without GlitchTip; Oracle stays the preferred long-term host |
| Staging host, option (a), the default (hosting order of 28 Sep 2026): Oracle Cloud Always Free, Ampere A1 (2 OCPU / 12 GB, full profile, 24/7) | Always Free [V] | from B16 through 28 Feb 2027 | **$0** | The card checked at sign-up verifies identity and is not charged unless the account is upgraded (never) [V]; capacity can be scarce [V]; idle reclaim avoided by real use only (§5.4.6) |
| Staging host, option (b), only if (a) fails: Azure for Students B2als v2 (4 GB, lean profile) + static IPv4 + disk | $0.0432 an hour; IPv4 $3.65 a month [V]; disk [U, read when created] | until the credit's forecast end (≈ 4 months on the 07:00–23:00 timer, §5.4.1) | **$0** (≈ US$25–35 a month drawn from the US$100 credit) | No card needed [V]; a used-up credit disables the subscription, never bills it [V] |
| Staging host, option (c): the student's PC + Tailscale Funnel (or a Cloudflare Quick Tunnel) | Funnel on every plan [V]; Quick Tunnels need no account [V] | demo days | **$0** | Demos only; stable name with Funnel (§5.6.3) |
| Staging hostname: DuckDNS (options a/b), the tunnel's name (c), `sslip.io` fallback | Free [V] | — | **$0** | Replaces the bought domain; keeps the Keycloak issuer stable across rebuilds (§5.6.3, §7.1) |
| Azure for Students (backup blobs, Entra test directory) | blobs $0.01 per GB a month [V]; Entra ID Free [I] | 5 | **$0** (cents from the credit) | No card needed [V] |
| Watchdog: GitHub Actions `uptime-probe` | inside GitHub Pro's 3,000 minutes [V] | — | $0 | Replaces a watchdog VM and its IPv4 (§14.4); Uptime Kuma optional |
| Oracle Monitoring alarms + Notifications e-mail (option a, the idle watch, §5.4.6) | Always Free: 500 million ingestion data points; 1,000 e-mails a month [V] | 2 alarms | $0 | Watches Oracle's own `MemoryUtilization`, the number the idle rule reads |
| GitHub Pro (private repo, 3,000 Actions minutes) | $0 through the Student Pack [V] | — | $0 | Private until results (PLAN D-defaults) |
| Codemagic iOS simulator lane | 250 free macOS minutes a month [V] | — | $0 | No Mac available |
| EAS Build | Free plan [V] | — | $0 | Backup lane |
| Expo Push + FCM | "No cost" [V]; FCM free [V, research 04] | — | $0 | Platform-imposed; replaceable (§10.1) |
| Apple Developer Program | $99 a year [V, research 03] | — | **$0** (branch A: USJ's team; branch B: simulator videos) | APP-CONCEPT §2: no $99 fee |
| Google Play developer account | $25 one-time [V, research 03] | — | $0 (APK sideloading for the competition) | Paid by USJ at go-live, if at all |
| Mapbox Directions `driving-traffic` (extra 2, optional) | Card-free trial: 10,000 requests a month [V]; used only if S-TRF-1 finds Lebanese traffic | — | $0 | Traffic-aware ETAs at key moments only; otherwise the free OSRM model |
| OSRM, Planetiler + PMTiles, MapLibre, Keycloak, Uptime Kuma, Caddy, restic, Supabase (self-hosted) | OSS | — | $0 | Brief: free / open source first |
| Test WAF for the WAF lane: `coraza-caddy` + OWASP CRS 4.25 LTS (`waf` profile, full profile only; added Wed 7 Oct 2026, ADD-SEC) | OSS (Apache-2.0) | from B50a | $0 (≈ 0.1–0.3 GB of the A1's memory [I]) | The 7 Oct instruction's WAF compatibility, shown with open-source tools (§7.4) |
| **Total** | | | **$0 out of pocket** (the Azure credit is drawn, never topped up) | |

**Alternatives:** Plan B (Supabase Cloud Free + a sidecar on one of the free options, §5.6.4) is $0 too. Every option of §5.6.3 is $0; they differ only in limits (Oracle's capacity and idle rule, the credit's length, the PC being on).

### 17.2 Production at USJ (after adoption)
| Item | Cost | Note |
|---|---|---|
| Software licences (the whole stack) | $0 | Deployed and shipped code: Apache-2.0 / MIT / BSD-2-Clause / BSD-3-Clause / PostgreSQL, plus GPL-2.0-or-later for PostGIS (server-side, unmodified, used through SQL); map data ODbL-1.0; map style design CC-BY-4.0; fonts OFL-1.1; icons Apache-2.0 / CC0-1.0 / MIT. Copyleft tools (LGPL, GPL, AGPL) and the source-available `@sentry/cli` (FSL-1.1-MIT) are tool-only. Full list in §3.1 (amended Wed 7 Oct 2026, ADD-TECH: this row said only "Apache-2.0 / MIT / BSD / PostgreSQL / OFL") |
| Server(s) | USJ's own virtualisation: one 8 vCPU / 32 GB / 250 GB VM (pilot) | For reference only (USJ's cost, not the student's): a comparable public-cloud VM is a Hetzner CX43 at €15.99 a month [V] (EU, not Lebanon) |
| Certificates | $0 (ACME) or USJ's HARICA contract | |
| WAF (added Wed 7 Oct 2026, ADD-SEC) | $0 to CoUSJ: USJ's existing WAF, under STI's product and licence [I] | Configured from the integration sheet (§7.4); a cloud-hosted WAF would also be a data processor (08 §20.6) |
| Domain | $0 (a `usj.edu.lb` subdomain) | |
| Microsoft Entra ID | Included in USJ's Microsoft 365 | Group-based app-role assignment needs Entra ID P1 [V] (probably in USJ's A3/A5 plan [I]) |
| Apple Developer Program | $99 a year, or $0 with the fee waiver for accredited educational institutions [V, research 03] | Needed for the App Store and iOS push |
| Google Play | $25 one-time [V] | Organisation account needs a D-U-N-S number [V, research 07] |
| Expo Push / FCM / APNs | $0 [V] | |
| Traffic provider (Mapbox) | `none` by default in production until STI decides (04 OQ4-2); with a card, 100,000 requests a month free, then paid | The guard makes overage impossible by default |
| Wallet partner | Per USJ's contract (extra 6) | Out of our scope |
| Backups storage | USJ's storage | |
| Operations | STI time: patching, the monthly OSRM refresh, the quarterly tiles refresh, restore drills | Runbooks provided |

---

## 18. Acceptance checks for this area ("done when")

| ID | Check | Evidence |
|---|---|---|
| AC-ARCH-1 | `pnpm dev:up` on a clean WSL2 brings up the CLI stack, Keycloak, OSRM and tiles; `pnpm dev:doctor` is green; a Keycloak persona signs in on the emulator and on the borrowed phone | Terminal output + a screen recording |
| AC-ARCH-2 | `env:check`, `cleartext-guard`, `stack-parity`, `profile-guard` and gitleaks all fail on a planted violation (one test PR each) and pass on `main`. *Amended Tue 10 Nov 2026 (S0-163):* a planted-violation proof is a test in the step, or a local run whose output is pasted in the step record (09 §4.2), not a pull request | CI runs (*S0-163: the step's tests, or the step record for a local run*) |
| AC-ARCH-3 | Staging answers on every hostname of §7.1 over TLS; testssl.sh (or SSL Labs) grade A; HSTS present; ports other than 22/80/443 closed (external `nmap`; on the PC host, no inbound port at all); `host-audit.sh` finds no `0.0.0.0` binding | Reports in `evidence/` |
| AC-ARCH-4 | A Caddy access-log line for an OAuth callback and a search RPC contains no query string, no full IP and no auth header; the CI log-grep test (§14.2) passes | Log excerpt + CI run |
| AC-ARCH-5 | Preflight refuses: a production `.env` with `KEYCLOAK_ENABLED=true`; an upstream default secret; `http://` public URLs; Realtime `private_only=false` | Script output |
| AC-ARCH-6 | The identity switch: a Keycloak persona and an Entra test user both sign in on staging with the same claim shape; the edge personas are refused | Screen recordings + JWT claim dump (fictitious users only) |
| AC-ARCH-7 | Push: an accept on staging reaches the Android phone within 10 s at p95 over 50 sends, with 0 duplicates; the iOS simulator shows a `simctl`-injected push that opens the right screen | CI video + timings |
| AC-ARCH-8 | OSRM golden routes pass after a blue/green refresh; with OSRM stopped, publishing still works and distances show "estimated" | Script output + screenshot |
| AC-ARCH-9 | Tiles load from `tiles.*` only (a network capture shows no request to any third-party tile host) | Proxy capture |
| AC-ARCH-10 | Backup → `restore-drill.sh` restores into a throwaway project, the pgTAP subset passes, and the duration is recorded; erasure replay is proven with a persona deleted after the snapshot | Drill log |
| AC-ARCH-11 | `ops-health` goes red when the outbox is blocked, a cron job fails, or the backup is stale, and the watchdog probe (`uptime-probe`; Uptime Kuma if used) sends the alert e-mail | Screenshot |
| AC-ARCH-12 | `compose-smoke` with `APP_ENV=ci` boots the production compose on a CI runner and passes the smoke flow | CI run |
| AC-ARCH-13 | The Codemagic lane produces a simulator video of the sign-in → publish → request flow, tagged with the SHA, within 250 minutes a month | Artifact + minutes log |
| AC-ARCH-14 | The k6 morning-peak test meets the §15.3 targets on the largest free host available (the full-profile Oracle A1, 2 OCPU / 12 GB, or the PC from its own network), with the host size stated in the report; the pilot-VM result is extrapolated, never claimed as measured | k6 report |
| AC-ARCH-15 | The DG rehearsal: the staging host is rebuilt from the deployment guide alone (a fresh VM; on option (a), the Oracle A1, either a fresh VM elsewhere or the A1's boot volume replaced in place, never a terminated instance, §5.4.6; hosting order of 28 Sep 2026, verifier fix), restored from backup, and serving again within the RTO, with the same free hostname and Keycloak issuer (no app rebuild, no redirect-URI change) | Timed recording |
| AC-ARCH-16 | Option (a) only (hosting order of 28 Sep 2026): the A1 is inside the Always Free limits (2 OCPU / 12 GB); the Compute Instance Monitoring plugin is on; the first full week's lowest hourly mean of Oracle's `MemoryUtilization` is recorded at G-F, ≥ 30 % expected (a lower genuine reading is handled as §5.4.6 says, never with load; verifier fix, 28 Sep 2026); both Oracle alarms exist and a test e-mail arrived; `ops-health` reports `idle_margin`, and a planted floor above the measured value makes the probe's daily run fail; `host-audit.sh` finds no load-generator process (`stress-ng`, `lookbusy`) | Screenshots + probe run + audit output |
| AC-ARCH-17 | Client-IP chain (added Wed 7 Oct 2026, ADD-SEC): PT-RATE-05 passes on staging (a spoofed `X-Forwarded-For` or `Sb-Forwarded-For` from an untrusted source changes neither the bucket nor the audit address) and PT-RATE-06 in `compose-smoke` (two clients behind a trusted source get separate buckets and their own audit addresses); the access log shows masked client IPs only; S-EDGE-1 recorded; `GET /healthz` answers 200 with no key | Test output + log excerpt + spike note |
| AC-ARCH-18 | WAF lane (added Wed 7 Oct 2026, ADD-SEC): on the `waf-*` hostnames in blocking mode, the weekly `waf-lane` run is green (PT-WAF-01..06, 08 §25.4); every exclusion is scoped and justified; the demo and DAST hostnames are outside the WAF; the integration sheet carries the measured values; the claim reads "passes the OWASP CRS 4.25 LTS at paranoia level *n* with *N* exclusions" | `evidence/waf/<date>/` + `infra/waf/cousj-exclusions.conf` |

---

## 19. Ordered steps for this area (one PR each, tests first)

The steps interleave with the other sections' steps in APP-CONCEPT §5 order; the numbers here only fix the order inside the architecture track. Each step ends only when its checks pass, the regression suite is green, and the docs are updated.

| Step | Content | Depends on | Done when |
|---|---|---|---|
| ARCH-1 | Monorepo skeleton: `APP_ENV` scheme, every `.env.example`, `.gitignore`, gitleaks, `env:check`, `profile-guard`, `docs/ig/prerequisites.md` | — | AC-ARCH-2 (for these guards) |
| ARCH-2 | Local stack: CLI `config.toml`, sidecar compose (Keycloak with the realm file, OSRM, tiles Caddy), `dev:up`, `dev:doctor`, the single-issuer hostnames | ARCH-1 | AC-ARCH-1 (sign-in joins the identity design's first step) |
| ARCH-3 | App config variants: `app.config.ts`, IDs and schemes, `with-dev-cleartext` plugin, `cleartext-guard`, `get_public_config()` read at start-up | ARCH-2 | Three variants installed side by side; the guard fails on a planted exception |
| ARCH-4 | OSRM and tiles builds, style, golden routes, degradation flag | ARCH-2 | AC-ARCH-8 (local), AC-ARCH-9 (local) |
| ARCH-5 | Staging host: the student signs up for the free option of §5.6.3 (a Oracle, else b Azure, else c the PC; hosting order of 28 Sep 2026) and creates the server and the DuckDNS name; on (a), the idle watch of §5.4.6; only if Azure (b), the `staging-power` schedule; `host-audit.sh`, the provider firewall, SSH hardening, Docker install runbook, `dns-update.sh` | ARCH-1 | Audit script green; the measured peak RAM of the chosen profile fits the host; on (a), AC-ARCH-16's host part (limits, plugin, alarms, no load generator; its `idle_margin` part is ARCH-9's; verifier fix, 28 Sep 2026) |
| ARCH-6 | Staging compose: vendored upstream, our override and profiles, Caddyfile template, preflight, `deploy.sh`, `deploy-staging` workflow with manual approval, `smoke.sh`; the client-IP chain and `/healthz` (§7.2; amended Wed 7 Oct 2026, ADD-SEC) | ARCH-4, ARCH-5 | AC-ARCH-3, -4, -5, -17 |
| ARCH-7 | Realtime tenant settings (`private_only`, limits) and the JWT refresh rule | ARCH-6 | Non-member receives 0 messages; public join refused |
| ARCH-8 | Push plumbing: Firebase non-prod project and EAS credentials (student's actions), `PushProvider`, `notify-dispatch` wiring to the outbox | ARCH-6 + the domain design's outbox | AC-ARCH-7 (Android part) |
| ARCH-9 | Observability: the log-grep CI test, `ops-health`, the watchdog probe `uptime-probe` (Uptime Kuma optional, §14.4); on (a), the `idle_margin` check (§5.4.6) | ARCH-6 | AC-ARCH-4, AC-ARCH-11; on (a), AC-ARCH-16's `idle_margin` part (the first-week chart is recorded at G-F; verifier fix, 28 Sep 2026) |
| ARCH-10 | Backups: `backup.sh`, `restore.sh`, `restore-drill.sh`, erasure replay, off-site repository | ARCH-6 | AC-ARCH-10 |
| ARCH-11 | iOS lane on Codemagic (+ EAS backup profile), Xcode assertion, F3 fix | ARCH-3, ARCH-6 | AC-ARCH-13, AC-ARCH-7 (iOS part) |
| ARCH-12 | `compose-smoke` weekly job with `APP_ENV=ci` | ARCH-6, ARCH-10 | AC-ARCH-12 |
| ARCH-13 | Own Entra test directory and the provider switch (after the core, as the identity design schedules) | ARCH-6 | AC-ARCH-6 |
| ARCH-14 | Traffic adapter and quota guard (with extra 2) | ARCH-4 | Fallback proven with the key removed; quota banner at 80% |
| ARCH-15 | Production readiness: Caddy rate-limit build, production preflight rules, DG and runbooks, k6 load test, DG rehearsal | all above | AC-ARCH-14, AC-ARCH-15 |
| ARCH-16 | WAF lane (B50a, before ARCH-15's B100; added Wed 7 Oct 2026, ADD-SEC): the `waf` profile, the `waf-*` names, `infra/waf/`, the `waf-lane` job in detection mode, the integration sheet draft; blocking mode at the start of B99 | ARCH-6 | AC-ARCH-18 (its blocking part at B99) |

---

## 20. Open questions (not decidable by us; each has a default)

| # | Question | Who | Recommended default |
|---|---|---|---|
| OQ-1 | ~~Staging budget~~ **Answered by the student (Mon 28 Sep 2026): free options only**, no paid server (00 index OQ-ST-01) | — | AR-2, §5.4.1, §5.6.3 (hosting order of 28 Sep 2026: Oracle first): (a) Oracle Always Free, (b) Azure for Students credit, only if (a) fails, (c) the PC + Tailscale Funnel, the demo backup |
| OQ-2 | Do the free hosts work for the student, in the order of 28 Sep: does Oracle accept the sign-up (card checked, not charged) and have A1 capacity (2 OCPU / 12 GB) in the chosen home region; only if not, does the Azure for Students subscription allow a B2als v2 (4 GB) in an EU region? (sign-up attempts, not questions: 00 index OQ-SP-2; replaces the Hetzner sign-up question) | The student tries, before B16 | (a) fails → another availability domain, or a retry later; still failing → (b); (b) fails → (c) for the demo days and Plan B (§5.6.4) |
| OQ-3 | ~~Buy a staging domain~~ **Answered by the student (Mon 28 Sep 2026): no bought domain** (00 index OQ-ST-01) | — | A free DuckDNS name on (a)/(b), the Tailscale Funnel name on (c), `sslip.io` as the fallback (§7.1); the issuer stays stable as §5.6.3 explains |
| OQ-4 | Production hosting at USJ: VM or cloud, OS, reverse proxy, certificates (HARICA or ACME), hostnames (`*.cousj.usj.edu.lb`?), monitoring and backup target | STI (after results) | One Ubuntu 24.04 VM with 8 vCPU / 32 GB / 250 GB, our Caddy with ACME, the §7.1 names, our Uptime Kuma, off-site backups on a second USJ site; if USJ's WAF fronts CoUSJ (e-mail 2, question 2's default), TLS ends at the WAF with STI's HARICA certificates and Caddy uses them without ACME (§5.5, §7.4; amended Wed 7 Oct 2026, ADD-SEC) |
| OQ-5 | Does the Azure for Students sign-up with a personal Microsoft account give a usable subscription (verification succeeds; the free B-series VM is allowed in some region; the default directory can host our test users)? | The student tries | Yes. The staging VM matters only if Azure hosts staging (option b, when Oracle fails; hosting order of 28 Sep 2026); if it is blocked then: retry (a), or (c) for the demo days (§5.6.3); uptime needs no VM (`uptime-probe`, §14.4); off-site backups go to the free target of §13.1; if the directory is unusable: Keycloak only, stated honestly in the deck |
| OQ-6 | ~~Alert channel for Uptime Kuma and GlitchTip~~ **Decided (critic pass; GlitchTip dropped since, ADR 0017):** e-mail to the project account address | — | — |
| OQ-7 | May the staging stack (fictitious data only) run in the EU until 28 Feb 2027? | USJ (only if raised) | Yes: no real personal data, and production stays in Lebanon |
| OQ-8 | Campus update of 2 Oct 2026: which place ↔ campus routes are pinned in `route_cache`, now that there are 9 campuses? (02 §6.2.4 and §14 own the rows) | The owners of 02 and 04 | Every active seed place to and from every active campus (≈ 900 routes); the routing smoke checks one route per campus (§9.1). The campus points are reference points, not gates (02 §6.2.1; index OQ-EB-35): a route ends at the point until USJ names a drop-off gate |
| OQ-9 | Does STI run a PostgreSQL service that CoUSJ should use in production (version; PostGIS, pg_cron, pg_net and the other extensions of §3.2), or is a dedicated PostgreSQL 17 inside the delivered Docker environment acceptable? (added Wed 7 Oct 2026, ADD-TECH) | STI (e-mail 2, question 5; index OQ-EB-47) | A dedicated PostgreSQL 17 shipped with the solution (§3.2); an external cluster becomes an AT-5 step if STI asks |
| OQ-WAF-1 | Which WAF will front CoUSJ (the F5 seen on usj.edu.lb is inferred)? Can bot defence and JavaScript challenges be off on `api.*`? Are WebSocket upgrades allowed? What do « tests de sécurité appropriés » cover, and who at STI is the contact? (added Wed 7 Oct 2026, ADD-SEC) | M. El Bitar / STI: **asked in e-mail 2, question 2** (index OQ-EB-44) | E-mail 2's default: compatibility shown with an open-source WAF (the OWASP CRS) in front of our test environment, plus the integration sheet (§7.4), a security test plan and a pentest report |
| OQ-WAF-2 | The integration details: TLS termination and re-encryption, size limits, WebSocket frame limits and idle timeout, the JSON block page, log masking and SIEM retention, the health monitor, the rule-exception process (added Wed 7 Oct 2026, ADD-SEC) | STI, at handover, from the integration sheet | The sheet's values (§7.4); STI tunes its policy from them |
| OQ-WAF-3 | Are campus Wi-Fi and eduroam users behind a few NAT addresses? That sets the per-IP edge limits (added Wed 7 Oct 2026, ADD-SEC) | STI, at handover | Assume yes: the edge per-IP limits are sized at B100 from the k6 profile; business limits stay per member in SQL (08 §14) |
| OQ-WAF-4 | Does USJ's campus network block dynamic-DNS or tunnel names (`*.duckdns.org`, `*.ts.net`), which would break the demo from campus Wi-Fi? (added Wed 7 Oct 2026, ADD-SEC) | The student tests, before Fri 18 Dec 2026 | Test staging from campus Wi-Fi before 18 Dec; keep a mobile-data hotspot as the demo fallback |

---

## 21. New names proposed

| Name | Kind | Meaning |
|---|---|---|
| `APP_ENV` = `local` \| `ci` \| `staging` \| `production` | Environment variable | The server-side environment switch (compose, scripts); app builds use the profile names `development` \| `e2e` \| `staging` \| `production` (05 §18) |
| `app.env`, `app.auth_allowed_providers`, `app.auth_allowed_tids`, `app.auth_allowed_email_domains`, `app.staff_mfa_required` | Postgres database-level settings (GUCs) | Deploy-time environment identity for SQL and the auth hooks, not editable from the console |
| `get_public_config()` | Public RPC (anon + authenticated, read-only) | Returns only the `app_settings` rows with `visibility = 'public'` (02): `auth.provider`, `app.min_version`, `app.maintenance`, `app.environment_label`, `wallet.provider`, `map.tiles_source`, `map.tiles_url`, `map.glyphs_url`, `map.sprite_url`, `support.contact_email` |
| `app_settings.visibility` (02; replaces the proposed `is_public`) | Column | `public` marks the rows `get_public_config()` may return |
| `private.traffic_api_usage` (02/04; replaces the proposed `provider_usage`) | Table | One row per traffic-provider call, no coordinates or durations, for the budget guard |
| `notify-dispatch`, `fuel-price-fetch`, `ops-health` | Edge Functions | Push dispatch, the fuel feed (extra 3), the health endpoint. Routes, detours and quotes are section 03/04's `trip-quote` and `search-trips`, live ETAs 04's `eta-live` (the proposed `route-compute` and `eta-compute` are retired) |
| `TrafficProvider` (section 04: `none` = the free model, `mapbox`), `PushProvider` (`ExpoPushProvider`, `DirectFcmApnsProvider`, `FakePushProvider`) | TypeScript interfaces and adapters | §9.2, §10.1 |
| `avatars`, `exports`, `fuel-snapshots` | Storage buckets | §11 |
| `internal_functions_secret` | Vault secret name | The key of the signed header of `pg_net` → Edge Function calls (§4 row 16) |
| `internal_functions_url` | Vault secret name (*added Fri 13 Nov 2026, B13a*) | The Edge Functions' base address for `pg_net`, set by the deploy script; in Vault rather than a setting, so no admin and no session can point the signed wake elsewhere |
| `core`, `pooler` (student answer 28 Sep 2026: Supavisor, off in the lean set), `studio`, `edge`, `routing`, ~~`observability`~~ (dropped, ADR 0017, amended Fri 18 Dec 2026), `backup`, `idp-dev`, `mockwallet`; staging sets **full**, **lean** (only if Azure since the hosting order of 28 Sep), **PC** (values of `COMPOSE_PROFILES`) | Compose profiles | §5.4.4 |
| `api`, `console`, `tiles`, `errors`, `www`, `idp`, `pay`, `status` | Hostname labels | §7.1 |
| `PUBLIC_HOST_MODE` (`subdomains` \| `single`), `DUCKDNS_TOKEN` | Environment variables (student answer 28 Sep 2026) | §6.2, §7.1: the PC host's single tunnel name; the free DuckDNS name's update token |
| Hosting options, in the try order since the hosting order of 28 Sep 2026: (a) Oracle Always Free, (b) Azure for Students (only if (a) fails; the timer, the lean set and `staging-power` are "only if Azure"), (c) the PC + Tailscale Funnel, the demo backup (Cloudflare Quick Tunnel last resort); the free name `<name>.duckdns.org` (example `cousj-staging`). Records written before 28 Sep's hosting order use (a) Azure, (b) Oracle | Staging hosting vocabulary (student answer 28 Sep 2026) | AR-2, §5.6.3, §7.1 |
| `idle_margin` (`ops-health` check, option a only), the two Oracle Monitoring alarms (memory under 30 %; metric absent), the 30 % idle floor | Idle-reclaim watch (hosting order of 28 Sep 2026) | §5.4.6, §14.4, §14.5, AC-ARCH-16 |
| `app.cousj.dev`, `app.cousj.staging`, `lb.edu.usj.cousj`; schemes `cousj-dev`, `cousj-staging`, `cousj` | App identifiers | §7.3 |
| `cousj-supabase` | Keycloak client ID | §8.2 |
| `cousj` (Expo project), `cousj-nonprod` (Firebase project), "CoUSJ Test Directory (fictitious)", "CoUSJ staging" (Entra app registration) | External account objects | §8.3, §10.3 |
| `development`, `e2e`, `staging`, `production` | EAS build profiles (05 §18 owns them) | §16 |
| `scripts/`: `gen-secrets.sh`, `preflight.sh`, `deploy.sh`, `smoke.sh`, `host-audit.sh`, `backup.sh`, `restore.sh`, `restore-drill.sh`, `osrm-build.sh`, `tiles-build.sh`, `lan-host.sh`, `supabase-docker-diff.sh`, `dns-update.sh` (student answer 28 Sep 2026); `pnpm` scripts `dev:up`, `dev:down`, `dev:doctor`, `env:check` | Tooling | §5, §6, §9, §13 |
| CI checks `env:check`, `cleartext-guard`, `stack-parity`, `profile-guard`, log-grep test; workflows `pr-checks`, `nightly-android-e2e`, `compose-smoke`, `ios-sim`, `deploy-staging`, `uptime-probe` and `staging-power` (student answer 28 Sep 2026; §14.4, §5.4.1; `staging-power` only if Azure since the hosting order of 28 Sep) | CI | §5.3, §6.5 |
| `infra/compose/images.lock`, `infra/supabase-docker/` (vendored), `infra/caddy/Caddyfile.tmpl`, `infra/keycloak/realm-usj-dev.json`, `infra/watchdog/` | Repo paths | §3, §5.4, §8.2 |
| `design/tools/map-lab/` (from `ui-design/design/tools/map-lab/`, copied at B01; variant D in `styles/variants.mjs`) | Repo path (campus update of 2 Oct 2026; the tool already exists, only its repo place is new) | §9.3: the Step 0 map renderer and the style D overrides |
| `security/licence-exceptions.yaml` | Repo path (added Wed 7 Oct 2026, ADD-TECH) | 09 A3's licence allow-list exceptions; first entry `@sentry/cli` (FSL-1.1-MIT, build-time only) |
| `keycloak` (database and role, staging only); `KC_DB`, `KC_DB_URL`, `KC_DB_USERNAME`, `KC_DB_PASSWORD` | Keycloak's PostgreSQL store; environment variables, names only in `.env.example` (added Wed 7 Oct 2026, ADD-TECH) | §8.2 |
| Classes *open source*, *free proprietary service*, *paid*; ships as *deployed*, *shipped*, *tool-only*, *external*; exit statuses *built*, *documented*, *none: platform-imposed*, *not needed* | Register vocabulary (added Wed 7 Oct 2026, ADD-TECH) | §3.1 |
| `TRUSTED_PROXY_CIDRS`, `EDGE_RATE_AUTH_PER_MIN`, `EDGE_RATE_API_PER_MIN`, `WAF_ENGINE_MODE`, `WAF_BLOCKING_PARANOIA`; the compose-override settings `GOTRUE_SECURITY_SB_FORWARDED_FOR_ENABLED=true` (env name [V, Auth README], proved by S-EDGE-1) and, if needed, `GOTRUE_RATE_LIMIT_HEADER=Sb-Forwarded-For`; the `waf` profile; the labels `waf-api`, `waf-console`, `waf-tiles`, `waf-errors`; `/healthz`; `infra/waf/` (`coraza.conf`, `cousj-exclusions.conf`); `docs/dg/waf-integration.md`; `evidence/waf/<date>/`; spike S-EDGE-1; AC-ARCH-17, AC-ARCH-18; ARCH-16 | Edge and WAF (added Wed 7 Oct 2026, ADD-SEC) | §6.2, §7.1, §7.2, §7.4, §18, §19 |
| `VITE_IDP_END_SESSION_URLS` (added Wed 7 Oct 2026, ADD-AUTH) | Console build-time public variable (class C1) | The IdP end-session URL for each `auth.provider` value (06 §4.4; §8.4.1 item 13) |
| §8.4.1 "STI registration request" checklist; runbook stub `RB-AUTH-RELINK` (08 §5.6) (added Wed 7 Oct 2026, ADD-AUTH) | Deployment-guide section and runbook | The numbered request STI fills in its tenant; the answer if the production registration ever has to change |
| OQ-9, OQ-WAF-1 … OQ-WAF-4 (added Wed 7 Oct 2026) | Open questions | §20 |

---

## Sources (read 27 Sep 2026 unless noted)

- GitHub Student Developer Pack: https://education.github.com/pack
- DigitalOcean leaving the Pack: https://github.com/orgs/community/discussions/201240 · https://www.digitalocean.com/community/questions/does-the-github-students-pack-removed-from-digitalocean
- Azure for Students: https://azure.microsoft.com/en-us/free/students · B-series free hours and student quotas (Microsoft Q&A): https://learn.microsoft.com/en-in/answers/questions/5891140/azure-for-students-cannot-create-b1s-vm-quota-erro · Azure Retail Prices API: https://prices.azure.com/api/retail/prices
- Entra tenant creation (free and trial accounts): https://learn.microsoft.com/en-us/entra/fundamentals/create-new-tenant
- Hetzner price adjustment of 15 Jun 2026 (kept only for §17.2's production reference price; the competition uses no paid server): https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/
- Oracle Cloud Always Free: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm · Free Tier sign-up and card ("Your credit card will not be charged unless you upgrade your account"; A1 limits 2 OCPU / 12 GB), read 28 Sep 2026: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm
- Oracle, re-read for the hosting order of 28 Sep 2026 (§5.4.1, §5.4.6): the idle-reclaim rule, A1 allowance, home region, capacity, Monitoring and Notifications allowances, Object Storage 20 GB: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm · Free Tier FAQ (card authorisation holds, "accounts left idle for 30 days", "out of host capacity" can take several days, A1 above the allowance at trial end disabled then deleted): https://www.oracle.com/cloud/free/faq/ · home region "not changeable after your tenancy is provisioned": https://docs.oracle.com/en-us/iaas/Content/Identity/Tasks/managingregions.htm · `oci_computeagent` metrics (`MemoryUtilization`, the Compute Instance Monitoring plugin): https://docs.oracle.com/en-us/iaas/Content/Compute/References/computemetrics.htm · the halving of 15 Jun 2026 [V-2nd]: https://www.infoq.com/news/2026/07/oracle-cloud-free-tier-limits/ · https://terminalbytes.com/oracle-cloud-free-tier-changes-2026/ · reports of A1 instances disabled at the 18 Aug 2026 enforcement [U, title only; the page would not open on 28 Sep 2026]: https://community.oracle.com/customerconnect/discussion/974476/always-free-a1-instance-disabled-despite-being-within-new-2-ocpu-12-gb-limit · Oracle's idle notice as reproduced [V-2nd]: https://blog.51sec.org/2023/02/oracle-cloud-cleaning-up-idle-compute.html
- Supabase pricing: https://supabase.com/pricing · compute and connection limits: https://supabase.com/docs/guides/platform/compute-and-disk · pausing: https://supabase.com/docs/guides/platform/free-project-pausing · auth hooks: https://supabase.com/docs/guides/auth/auth-hooks · self-hosting: https://supabase.com/docs/guides/self-hosting/docker · upstream `.env.example` and compose: https://github.com/supabase/supabase/tree/master/docker
- Supabase Auth sessions config (source): https://github.com/supabase/auth/blob/master/internal/conf/configuration.go
- Supabase Realtime tenant defaults (source): https://github.com/supabase/realtime/blob/main/lib/realtime/api/tenant.ex · https://github.com/supabase/realtime/blob/main/config/runtime.exs
- Supabase Postgres image (WAL-G hooks): https://github.com/supabase/postgres/blob/develop/Dockerfile-17 · extensions: https://github.com/supabase/postgres/blob/develop/nix/ext/versions.json
- Codemagic pricing: https://docs.codemagic.io/billing/pricing/ · Expo pricing: https://expo.dev/pricing · EAS simulator builds: https://docs.expo.dev/build-reference/simulators/ · Expo push FAQ: https://docs.expo.dev/push-notifications/faq/ · sending notifications: https://docs.expo.dev/push-notifications/sending-notifications/
- GitHub Actions billing: https://docs.github.com/en/billing/concepts/product-billing/github-actions · runner pricing: https://docs.github.com/en/billing/reference/actions-runner-pricing
- TomTom pricing: https://docs.tomtom.com/pricing · TomTom Traffic API market coverage (no Lebanon, read 27 Sep 2026): https://docs.tomtom.com/traffic-api/documentation/tomtom-maps/v1/product-information/market-coverage · Mapbox sign-up without a card and trial limits: https://docs.mapbox.com/accounts/guides/signup/ · Google Maps Platform pricing: https://developers.google.com/maps/billing-and-pricing/pricing
- Caddy log filters: https://caddyserver.com/docs/caddyfile/directives/log · nip.io / sslip.io: https://nip.io/
- Edge and WAF (read Wed 7 Oct 2026; ADD-SEC): Caddy `trusted_proxies`, `client_ip_headers`, `trusted_proxies_strict`: https://caddyserver.com/docs/caddyfile/options · `reverse_proxy` forwarded headers: https://caddyserver.com/docs/caddyfile/directives/reverse_proxy · Supabase Auth `SbForwardedForEnabled` at v2.196.0: https://raw.githubusercontent.com/supabase/auth/v2.196.0/internal/conf/configuration.go · `RATE_LIMIT_HEADER`: https://github.com/supabase/auth/blob/master/README.md · Realtime protocol: https://supabase.com/docs/guides/realtime/protocol · coraza-caddy: https://github.com/corazawaf/coraza-caddy and https://api.github.com/repos/corazawaf/coraza-caddy/releases · OWASP CRS releases: https://api.github.com/repos/coreruleset/coreruleset/releases · CRS defaults: https://raw.githubusercontent.com/coreruleset/coreruleset/v4.25.2/crs-setup.conf.example · rule 920420: https://raw.githubusercontent.com/coreruleset/coreruleset/v4.25.2/rules/REQUEST-920-PROTOCOL-ENFORCEMENT.conf · rule 931130: https://raw.githubusercontent.com/coreruleset/coreruleset/v4.25.2/rules/REQUEST-931-APPLICATION-ATTACK-RFI.conf · Azure WAF size limits: https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/application-gateway-waf-request-size-limits · F5 Anti-Bot Mobile SDK: https://techdocs.f5.com/en-us/bigip-15-0-0/big-ip-asm-implementations/working-with-the-anti-bot-mobile-application-sdk.html · F5 WebSocket profile: https://techdocs.f5.com/en-us/bigip-17-5-0/big-ip-asm-implementations/securing-applications-that-use-websocket.html · F5 block page with 200 OK [V-2nd]: https://community.f5.com/discussions/technicalforum/irule-to-modify-response-code-for-asm-blocking-page/208052/replies/208055 · HARICA roots: https://news.harica.gr/tags/rootca · Tailscale forwarded headers [V-2nd]: https://docs.openclaw.ai/gateway/tailscale
- Free hostnames and tunnels (student answer, read 28 Sep 2026): DuckDNS https://www.duckdns.org/ and its API https://www.duckdns.org/spec.jsp · Public Suffix List https://publicsuffix.org/list/ · Tailscale Funnel https://tailscale.com/kb/1223/funnel · Cloudflare Quick Tunnels https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/ · Azure for Students (credit end: "your subscription and products will be disabled") https://azure.microsoft.com/en-us/free/students
- Keycloak downloads: https://www.keycloak.org/downloads
- Licences and latest releases (GitHub REST API, `GET /repos/{owner}/{repo}` and `/releases/latest`): louislam/uptime-kuma, caddyserver/caddy, Project-OSRM/osrm-backend, protomaps/go-pmtiles, restic/restic, wal-g/wal-g, keycloak/keycloak, getsentry/sentry-react-native, mholt/caddy-ratelimit
- Licences read on Wed 7 Oct 2026 for §3.1–§3.2 (ADD-TECH; GitHub REST API `GET /repos/{owner}/{repo}/license`): supabase/auth (MIT), PostgREST/postgrest (MIT), supabase/edge-runtime (MIT), supabase/realtime, supabase/storage, supabase/supavisor, envoyproxy/envoy, supabase/postgres-meta (Apache-2.0), supabase/postgres (PostgreSQL), fatedier/frp, cunnie/sslip.io, onthegomap/planetiler (Apache-2.0), zizmorcore/zizmor (MIT) · supabase/vault: https://raw.githubusercontent.com/supabase/vault/main/LICENSE · pgTAP: https://raw.githubusercontent.com/theory/pgtap/main/README.md · `@sentry/cli` (FSL-1.1-MIT): https://raw.githubusercontent.com/getsentry/sentry-cli/master/LICENSE · Keycloak databases: https://www.keycloak.org/server/db · Android `geo:` intent: https://developer.android.com/guide/components/intents-common · PostGIS: https://raw.githubusercontent.com/postgis/postgis/master/LICENSE.TXT · pg_cron: https://api.github.com/repos/citusdata/pg_cron/license · pg_net: https://api.github.com/repos/supabase/pg_net/license · Tailscale: https://tailscale.com/opensource · MapLibre: https://api.github.com/repos/maplibre/maplibre-react-native/license · Expo: https://api.github.com/repos/expo/expo/license · Maestro: https://api.github.com/repos/mobile-dev-inc/maestro/license · Docker Desktop terms: https://docs.docker.com/subscription/desktop-license/ · Entra and Supabase Azure pages of §8.3–§8.4.1 (cited inline)
- Reference research reused (with their own sources): `research/03-stack-architecture.md`, `04-geo-realtime-push.md`, `05-security-privacy.md`, `07-synthesis.md`, `09-live-location-safety.md`, `10-wallet.md`, `11-pricing-data.md`, `12-arrival-detection.md`; `PLAN.md` v4 §2.3 (traps F3–F8, F14, F16, F19, F22, F26) and §4.2–§4.4
