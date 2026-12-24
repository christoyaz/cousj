# ADR 0025: the console's campus map preview (MapLibre GL JS and pmtiles)

- **Status:** accepted, Wed 23 Dec 2026 (the student chose the preview on Fri 16 Oct 2026, S0-138; the libraries
  are Claude's call under the free-library rule, with this ADR, a licence line and a $0 cost row)
- **Step:** B44 (C07), part 4d
- **Design:** 06 §9.7 and §6.2; 07 §6.5 (map config); 08 §16.3

## Context

The campus page shows a small read-only map beside the form: the reference point and the outline, or the 300 m
circle. The console had no map library, and its CSP allowed only the API origin.

## Decision

| Library       | Version              | Licence      | Cost |
| ------------- | -------------------- | ------------ | ---- |
| `maplibre-gl` | 6.22.0 (10 Dec 2026) | BSD-3-Clause | $0   |
| `pmtiles`     | 4.5.0 (10 Aug 2026)  | BSD-3-Clause | $0   |

1. MapLibre GL JS, the web sibling of the app's MapLibre Native, with the app's bundled style and the public
   `map.*` URLs. `pmtiles` adds the `pmtiles://` protocol our tile archive needs (ADR 0016).
2. Both load only on a campus page (dynamic import). The worker is bundled as a file of the console's own origin,
   so `script-src 'self'` covers it and no `blob:` or `worker-src` entry is added.
3. The CSP's `img-src` and `connect-src` gain one origin: our own `tiles.<domain>`. OpenFreeMap's public hosts stay
   out, so a staff member's browser asks no third party for tiles; the `openfreemap` fallback draws nothing here.
4. Zoom only: no dragging, rotating or picking.

## Consequences

- The lazy chunk is about 1.1 MB (310 kB gzip) plus a 0.5 MB worker.
- Checked in a real Chromium under the console's CSP with no tiles (the worker ran, the shapes drew, no
  violation). Drawing real tiles from the staging tiles host, including the browser's handling of `Range` requests
  across origins, is UNVERIFIED until a run there.
