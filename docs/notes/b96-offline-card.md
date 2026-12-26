# b96-offline-card

B96, part 1 (X7): what the offline trip card holds, its encrypted store (`offline.v1`), saving it after each read
of the member's trips while `features.offline_card` is on, and clearing it on sign-out. No screen yet.

Left for before M70 ships: a cancel, block or sanction removes a card only at the next successful My trips read
(a passenger's line on a driver's card also needs that trip's page to be read),
and cards left by an app killed during sign-out stay encrypted until another member saves or the trip is past. The card holds no car (M70, X1) yet.

## CHANGELOG

### Added

- B96: the offline trip card's data, saved encrypted and cleared on sign-out (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B96  | Cloud thread (Claude Sonnet): offline card model and store, test-first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B96 | Decided by Claude: no TanStack persister (the app has no TanStack Query, so it would be a new dependency for nothing); the cards go through LargeSecureStore, with the member they belong to. |                  |

## steps-status

```yaml
steps:
  B96:
    status: in-progress
    notes: 'data, encrypted store, saving and clearing; the screen, Home entry and durable queue are left'
```
