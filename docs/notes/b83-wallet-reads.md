# b83-wallet-reads

A member reads their own test wallet: balance, held seats and history (B83, first part; top-up is not built).

## CHANGELOG

### Added

- B83: the server side of the test wallet's balance, held seats and history, shown to demo members once `features.wallet` is on. No screen yet.

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B83  | Cloud thread (Claude Sonnet 5.6): the wallet's three reads, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                           | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B83 | Claude: the reads come before top-up, which the small version leaves out. Amounts are `*_minor`. A demo member with no account yet is shown the $20.00 the first hold will give. A hold and its full return are not history lines. | 03 §4.11         |

## steps-status

```yaml
steps:
  B83:
    status: in-progress
    notes: 'The reads of balance, held and history; top-up and the screens are left.'
```
