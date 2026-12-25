# B47 — the advisor download survives a passing outage

## CHANGELOG

### Fixed

- B47: `db:advisors` tries the pinned download of `splinter.sql` again after a 5xx or a lost connection, three tries at most,
  and still fails if the file cannot be fetched or differs.

## AI-USAGE

| Date            | Step | What                                                                                    |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B47  | Cloud thread (Claude Sonnet, Opus reviewer): the advisor download retries, tests first. |
