# X2 · Traffic provider: design pass (B61)

Written Thu 24 Dec 2026. Nothing of X2 is built on any branch beyond the empty adapter. **X2 stays on
`traffic.provider = 'none'`**, and the student's order of 24 Dec is that nothing is built for it now and no account is
opened. This page is what a later thread needs. 04 §3.6, 02 §6.13.3 and 06 §9.10 stay the design; the corrections
below are proposals until B61 is signed.

## Read this first: Mapbox's terms

The repo's own study (`docs/design/research/map-traffic-feasibility-2026-10-16.md`, dated 16 Oct 2026) found that
Mapbox Product Terms §2.9.1 make Mapbox's mobile SDKs the only allowed way to reach its services "in mobile
applications", and calls that the main blocker for this app, which uses MapLibre. A call from our server "does not
obviously fix this" (marked unverified there). §1.4.1 also asks for the Mapbox logo and attribution, and S0-118b says
04 D4-7 is to be reconsidered against these terms before it is built. **So the recommendation is to leave X2 at
`none` for good unless the terms are shown to allow a server-side call.** The study also found that Mapbox lists
Lebanon for traffic, so the spike (04 §3.6.6) would test quality, not presence.

## What is on `main`

- `supabase/functions/_shared/traffic-provider.ts`: the interface of 04 §3.6.2 and `noneProvider`, which every
  setting value returns (B15). `eta-live` and `trip-quote` carry no traffic hint.
- No `traffic.*` settings row, no `private.traffic_api_usage`, no console tile or rows, no "Includes traffic" text.
- The published demo privacy notice says no traffic service receives the member's data.

## The frames

B61 asks for a re-check of the frames "drawn in B00", but the demo script (DS-X2-1) says no X2 frame is on the
canvas, and `C02-default-web.png` has no quota tile. So there is nothing to re-check. Claude's design choice: build
from 06's text with the existing components: on C02 a tile "Traffic calls this month" (calls per purpose, a banner at
80 %, admin only, 04 §3.6.4), on C10 the `traffic.*` rows with "Key: set / missing".

## Corrections the build needs

| Design says                                                     | Problem                                                                                  | Do this instead                                                                                                                          |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 04: `eta-live` makes the `t_minus_15` call                      | `eta-live` holds no server key, so it can neither read the staff settings nor reserve a call | `trip-quote`, which has one, answers the `t_minus_15` purpose at Start trip; the phone uses the ratio for 10 minutes (04 §5.6)           |
| 06 §9.10: C10 shows `key_configured`, refuses a missing key     | The database cannot see an Edge Function secret                                          | `trip-quote` records "key seen" with its own time in a private row each time it runs; no row or an old one reads as "unknown", not set   |
| 04 §3.6.3: per request and per trip limits                      | `traffic_api_usage` has no request id; a publish quote has no trip                       | Use the existing `private.rate_limit_counters` with the request, trip or member as key; `TrafficRequest.tripId` becomes optional         |
| 04 §3.6.4: check the caps, then call                            | Two calls at once can both pass                                                          | A server-only function counts and inserts the row under a lock (`ok = false` until a second one records the result; it counts either way) |

## Build parts, in order

Nothing is built now (the student, 24 Dec). Each part waits for the ones above it.

0. **Terms and account** (the student): confirm Mapbox's terms allow a server-side call; only then open the
   card-free trial account. Claude never signs up and never reads the token.
1. **Spike S-TRF-1** (about 80 lines: `tools/spikes/s-trf-1.ts`, `docs/spikes/S-TRF-1.md`): the student runs it with
   their own token; no staging. If it fails: `none` stays, the cost table says why, DS-X2-1 is a deck line, and
   whether steps B64, B66 and B67 are dropped is the student's call.
2. **Database** (about 350 lines, critical): `supabase/migrations/<v>_b64_traffic.sql` (the `traffic.*` rows,
   `traffic_purpose`, `private.traffic_api_usage`, its 13-month purge, the reserve and record functions, the key-seen
   row), `security/*-matrix.yaml`, `docs/data-inventory.yaml`, pgTAP.
3. **Adapter and guard** (about 300 lines, critical): `_shared/traffic-provider.ts` (Mapbox through `safeFetch`, the
   80 % rule) and its tests with a stubbed fetch, the fallback with no key; `MAPBOX_TOKEN` added by name to
   `infra/compose/docker-compose.cousj.yml` and both `.env.example` files (the student then sets it); an ADR, licence
   line and cost row.
4. **`trip-quote` wiring** (about 300 lines, critical): `publish`, `insertion`, `t_minus_15`, the key-seen write.
5. **Late-risk push** (about 150 lines, critical): the "Traffic looks heavier than usual" event of 04 §3.5 and its
   push text.
6. **App** (about 350 lines): `packages/schemas/src/eta-legs.ts` (`traffic_ratio`), `features/live/live-eta.ts` (uses
   the ratio), M36's "Includes traffic", the preview sentence on publish and request, `en.json`.
7. **Console (B66)** (about 300 lines, critical): `apps/console/src/pages/overview` and `settings`, the
   `key_missing` rule, Playwright and axe. Needs parts 2 and 4.
8. **Privacy text** (about 60 lines): the sentence of 04 §3.6.5 in a new notice version and in
   `docs/data-inventory.yaml`. **The student approves it**, and the DPO check 08 §23 X2 names is done, before anyone
   sets `mapbox` on staging.
9. **`e2-04`** (about 80 lines, `e2/traffic-hint.yaml`, adapter stubbed). Needs part 6.
10. **Mini-gate G-X2 (B67)** (about 150 lines, `docs/**`, `evidence/**`): fallback with the key removed, banner at
    80 %, stop coordinates only, core suite green, `deps/g-x2`, clip, remaining-work note, `traffic.provider` set in
    staging as S-TRF-1 allows (`none` stays the default). The `v0.5.0` tag is the student's.

## For the student

- X2-a: Mapbox's terms probably forbid this design (see the top). Recommended: keep `none` and do not open an account.
  The cost is that DS-X2-1 stays a deck line and steps B64, B66 and B67 are not built; only the student can cut them.
