# X2 · Traffic provider: design pass (B61)

Written Thu 24 Dec 2026. Nothing of X2 is built on any branch beyond the empty adapter. **X2 stays on
`traffic.provider = 'none'`**, and the student's order of 24 Dec is that nothing is built for it now and no account is
opened. This page is what a later thread needs. 04 §3.6, 02 §6.13.3 and 06 §9.10 stay the design; the corrections
below are proposals until B61 is signed.

## What is on `main`

- `supabase/functions/_shared/traffic-provider.ts`: the interface of 04 §3.6.2 and `noneProvider`, which every
  setting value returns (B15). `eta-live` and `trip-quote` carry no traffic hint.
- No `traffic.*` settings row, no `private.traffic_api_usage`, no console tile or rows, no "Includes traffic" text.
- The published demo privacy notice says no traffic service receives the member's data.

## The frames

B61 asks for a re-check of the frames "drawn in B00", but the demo script (DS-X2-1) says no X2 frame is on the
canvas, and `C02-default-web.png` has no quota tile. There is nothing to re-check. The console follows 06's text
instead, using the existing cards and settings form:

- **C02:** one tile "Traffic calls this month", `n of cap`, amber from 80 %, admin only, shown only when
  `traffic.provider` is not `none`.
- **C10:** the `traffic.*` rows of 04 §9 in a group "Traffic", with the month's calls and "Key: set / missing"
  read-only.

## Corrections the build needs

| Design says                                                       | Problem                                                               | Do this instead                                                                                                  |
| ----------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 06 §9.10: C10 shows `key_configured` and refuses a missing key    | The database cannot see an Edge Function secret                       | `ops-health` reports whether `MAPBOX_TOKEN` is set through a server-only function into one private row          |
| 04 §3.6.3: at most 1 `insertion` call per request per 10 minutes  | `traffic_api_usage` has no request id (02 §6.13.3)                    | Limit per trip and purpose per 10 minutes; no new column                                                         |
| 04 §3.6.4: check the caps, then call                              | Two calls at once can both pass the check                             | One server-only function counts and inserts the row under a lock, and a second one records the HTTP status       |

## Build parts, in order

Nothing starts before the student opens the Mapbox trial account (card-free; Claude never signs up) and puts
`MAPBOX_TOKEN` on staging. The spike comes first, so nothing is built if Mapbox has no Lebanese traffic.

1. **Spike S-TRF-1** (04 §3.6.6, about 80 lines: a script and `docs/spikes/S-TRF-1.md` with the numbers). Waits for:
   the account. **If it fails, stop here:** `none` stays, the cost table says "not used: Mapbox has no Lebanese
   traffic data", DS-X2-1 is a deck line (its §9 OQ-DS-4), and the remaining parts are a scope question for the
   student (their steps B64, B66 and B67 cannot all be met).
2. **Database** (about 350 lines, critical): the `traffic.*` settings rows, `traffic_purpose`,
   `private.traffic_api_usage` with its 13-month purge, the reserve and record functions, the key row, data
   inventory, matrix rows, pgTAP. Waits for: part 1 passing.
3. **Adapter** (about 450 lines, critical): Mapbox in `traffic-provider.ts` through `safeFetch`, the reserve call,
   the 80 % rule (only `t_minus_15`), wiring in `trip-quote` (`publish`, `insertion`) and `eta-live`
   (`t_minus_15`), `ops-health` key report, Deno tests with a stubbed fetch, including the fallback with no key. An
   ADR, a licence line and a cost row come with it. Waits for: part 2.
4. **App** (about 200 lines): `eta_source = 'traffic'` and "Includes traffic" on M36, the traffic sentence on the
   publish and request previews (04 §3.5). Waits for: part 3.
5. **Console (B66)** (about 300 lines, critical): the C10 rows and the C02 tile, Playwright and axe. Waits for: part 2.
6. **Privacy text and inventory** (about 60 lines): the sentence of 04 §3.6.5 in the privacy notice and
   `docs/data-inventory.yaml`. **The student approves the text.** It must be published before anyone sets the
   provider to `mapbox` on staging. Waits for: part 3.
7. **`e2-04`** (about 80 lines, `e2/traffic-hint.yaml`, adapter stubbed). Waits for: part 4.
8. **Mini-gate G-X2 (B67):** the fallback with the key removed, the banner at 80 %, stop coordinates only, core suite
   green, `deps/g-x2`, docs, clip, remaining-work note, then `traffic.provider` set in staging as S-TRF-1 allows
   (`none` stays the default). The `v0.5.0` tag is the student's.

## For the student

- X2-a: no X2 frame was ever drawn. Recommended: build the console tile and rows from 06's text with the existing
  components, with no new board.
