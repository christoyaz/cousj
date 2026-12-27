# b50a-lane-geojson

The weekly WAF lane was red (run 51986943698): the edge replaces the Accept header on three routes, so one test's
GeoJSON case reached the function, counted a third filter hit and left an extra report behind.

## AI-USAGE

| Date            | Step | What was done                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B50a | Cloud thread (Claude Sonnet): found why the WAF lane failed and sent one test case past the edge. |
