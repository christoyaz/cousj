# b44-campuses-map

C07 part 4d (design 06 §9.7, S0-138): the campus page shows a read-only MapLibre preview of the reference point and
the outline or the 300 m circle, redrawn as the fields change. The console CSP gains our own tiles origin. Proven by
`preview.test.ts`, `maplibre.test.ts`, `CampusMapPreview.test.tsx` and `tools/checks/console-site.test.ts`.

## CHANGELOG

### Added

- C07: a read-only map preview beside the campus form.

## AI-USAGE

| Date            | Step | What was done                                                     |
| --------------- | ---- | ----------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the campus map preview of page C07. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                     | Recorded in full               |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| Wed 23 Dec 2026 | B44 | (Claude, B44 lane) The console CSP's `img-src` and `connect-src` gain our own tiles origin and no other, as S0-138 asks. The two tests that pinned one CSP argument now pin two exactly. The `openfreemap` fallback draws no preview in the console.         | ADR 0025                       |
| Thu 24 Dec 2026 | B44 | (Claude, B44 lane) The console's total size baseline goes from 321,153 to 804,987 gzip bytes: the map library is a lazy chunk read only on a campus page. The first-load baseline is unchanged. This is the budget's own recorded exception (design 05 §16). | docs/perf/bundle-baseline.json |
