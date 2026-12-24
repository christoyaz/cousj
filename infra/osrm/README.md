# OSRM

The Lebanon routing graph (design 01 §9.1, 04 §3.1; ADR 0024). `tools/osrm/build.ts` (`pnpm osrm:build`) builds it
with the image `infra/compose/images.lock` pins; the compose files serve `current/` behind the `routing` profile.

The graph is never built on the staging host. The workflow `route-data` builds it each month, checks it with
`tools/osrm/check.ts` and sends it (runbook `docs/runbooks/staging-host.md`).
