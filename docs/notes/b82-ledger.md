# b82-ledger

The test wallet's ledger (B82, part 1). Nothing calls it, so the app behaves as before.

## CHANGELOG

### Added

- B82: the test wallet's ledger (double entry, append-only, hash-chained, no overdraft) with a nightly check. Not used yet.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B82  | Cloud thread (Claude Sonnet 5.6): the wallet's ledger, tests first, reviewed by Claude Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                      | Recorded in full       |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sat 26 Dec 2026 | B81 | The student: the wallet is built, the small part first (pay for a seat), then the full wallet if time allows, preferred; this replaces the condition of Wed 30 Dec. The hallway test of B81 is recorded as not done.                                                          | the student's message  |
| Sat 26 Dec 2026 | B82 | Claude: B82 lands in parts. The ledger first; then holds, the kill switch and the balance read. The provider package, `mockwallet` and `wallet_provider_events` move to B83, the first step that uses them. Every ledger writer takes the ledger's lock before any account's. | the migration's header |

## steps-status

```yaml
steps:
  B82:
    status: in-progress
    notes: 'Part 1, the ledger and its nightly check. Owed: holds, kill switch, the audit checkpoint of 08 §10.3, account closing at deletion (design review log X6-7), the wallet in the export and in the restore drill counts.'
```
