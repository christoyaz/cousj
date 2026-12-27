# b91-match-run-row

Issue 1353: staging's `ops-health` answered 503 because `saved-search-match` recorded no run while saved rides were
off, so it counted as stale. It now records an empty run. A test runs every scheduled job with all the extras off and
expects a run from each. The watchdog probe now names the failed checks of a 503, names only.

## CHANGELOG

### Fixed

- B91: the health check no longer fails while saved rides are off; the watchdog says which check failed.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B91  | Cloud thread (Claude Sonnet): the job's run row, the every-job test and the probe's naming. |
