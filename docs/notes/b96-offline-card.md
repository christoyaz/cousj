# b96-offline-card

B96, part 1 (X7): what the offline trip card holds and its encrypted store (`offline.v1`). No screen yet.

## CHANGELOG

### Added

- B96: the offline trip card's data and encrypted store (not reachable yet).

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B96  | Cloud thread (Claude Sonnet): offline card model and store, test-first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B96 | Decided by Claude: no TanStack persister (the app has no TanStack Query, so it would be a new dependency for nothing); the cards go through LargeSecureStore, with the member they belong to. |                  |
