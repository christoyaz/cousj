# b101-warm-search

B101, from the 04:57Z staging burst: the first real search after a deploy meets a functions runtime whose router has not yet loaded `search-trips` and its imports (the smoke test calls only `push-receipts` and `ops-health`). `smoke.sh` now sends one unauthenticated `POST` each to `search-trips` and `trip-quote` (the publishable key as caller; PostgREST refuses `search_trips` to `anon`, so no member, no write, no rate-limit row), prints a `WARM` line and never fails on the answer. Two tests. `smoke.sh` runs from the release folder (`deploy.sh` step 6), so it takes effect on the deploy that lands it; `deploy.sh` and its `lib` are not touched. What it saves is small and measured once: on staging, the first search after 150 s idle took 0.66 and 0.88 s without it and 0.63 s with it (one clean sample, a deploy spoiled the second), then 0.15 s warm, so the anonymous call saves some tens to a few hundred ms of the cold cost (one sample on each side, so no more can be said); the rest needs a member's own call, which this must not use. The cause of the burst itself is not proven. It also lasts only a while: a worker lives at most 400 s (`workerTimeoutMs` in the vendored `main/index.ts`) and may be dropped sooner without traffic. A quiet spell without a deploy is not covered; a keep-warm host timer would be a new host unit and is the student's word.

## CHANGELOG

### Changed

- Deploys (staging and production): the smoke test calls the search functions once each, as nobody, so the first search right after a deploy may be a little faster (some tens to a few hundred ms, one sample).

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): warm-up of the search functions in smoke.sh. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                      | Recorded in full                                        |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Decided by Claude: warm the search functions inside the smoke test with the publishable key only (no member, no write), rather than raise the 2 s limit or add a host timer; a keep-warm timer for quiet spells is left for the student's word because it is a new host unit. | docs/design/01-architecture.md §5 (Note as built, B101) |
