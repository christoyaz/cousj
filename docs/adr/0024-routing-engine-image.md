# ADR 0024: OSRM serves routes; its graph is built off the host (B15)

- **Status:** accepted, Wed 23 Dec 2026 (Claude, technical; OSRM itself is design 01 §3 and 04 D4-5)
- **Step:** B15, `tools/osrm/build.ts`, the `osrm` service of both compose files. **Design:** 01 §3, §9.1; 04 §3.1

## Decision

1. **Image:** `ghcr.io/project-osrm/osrm-backend:v26.9.0-debian`, by the digest of its multi-architecture index
   (linux/amd64 and linux/arm64). The design names `v26.9.0`; that plain tag is not published.
2. **Built off the host.** The 8 GB staging host never runs `osrm-extract` (ADR 0017): the graph is built elsewhere
   and only served there.
3. **Off by default.** The service is behind the `routing` profile in both compose files. A service with no graph
   would stop `docker compose up --wait`, so the profile joins the host only once the graph is there.
4. **Private and quiet.** No published port, warnings only in its log: OSRM's URLs carry coordinates (04 PV-2).
   _Amended Fri 25 Dec 2026:_ errors only (`--verbosity ERROR`), since v26.9.0's warnings name a failed request's
   whole target.

## Licence and cost

| Dependency                                       | Version         | Used for                                 | Licence      | Cost |
| ------------------------------------------------ | --------------- | ---------------------------------------- | ------------ | ---- |
| OSRM `osrm-backend` (container, not in our code) | 26.9.0          | routes, distance tables, the graph build | BSD-2-Clause | $0   |
| Geofabrik Lebanon extract (OpenStreetMap data)   | latest at build | the roads of the graph                   | ODbL 1.0     | $0   |

## What is not proven

The same OSRM version's npm binaries built a three-node graph and answered a route with these flags, with an empty
log at `WARNING` (cloud VM, 23 Dec). The container itself has not run: the VM's network refuses ghcr's blob host.
The `bash` healthcheck, `/opt/car.lua` and the real Lebanon build are unproven until they run in Actions or on a host.
