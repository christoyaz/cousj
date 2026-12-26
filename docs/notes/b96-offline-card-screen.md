# b96-offline-card-screen

B96, part 3 (X7): M70, the offline trip card, and Home's way to it while offline. The car (X1) and the quick
messages (they need the durable chat queue) are left, and the board's row icons.

Left for before the flag goes on (B97): a ride cancelled, blocked or sanctioned stays on the card until the next
successful My trips read; a flag switched off hides nothing already saved until that read.

## CHANGELOG

### Added

- B96: the offline trip card screen and its Home entry (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                 |
| --------------- | ---- | ------------------------------------------------------------- |
| Thu 24 Dec 2026 | B96  | Cloud thread (Claude Sonnet): M70 and its Home entry, tested. |

## steps-status

```yaml
steps:
  B96:
    status: in-progress
    notes: 'card data, screen and Home entry; the car, the quick messages and the durable chat queue are left'
```
