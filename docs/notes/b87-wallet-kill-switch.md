## CHANGELOG

### Added

- B87: `admin_set_wallet_enabled`, the admin call that turns paid rides (the test wallet) on or off. Paid rides
  stay off.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B87  | Cloud thread (Claude Sonnet): the wallet's kill switch call, test first, its matrix row and pgTAP. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                   |     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Sun 27 Dec 2026 | B87 | Decided by Claude: turning paid rides on also needs `features.wallet` on (06 §9.15 names pricing and the wallet checks only), since a seat is held on `wallet.enabled` alone. Turning them off is never refused for being off already; each press is audited. The red-checks refusal is `invalid_input` with `rule: invariants_red`, not a code of its own (06 corrected). |     |

## steps-status

```yaml
steps:
  B87:
    status: in-progress
    notes: 'the kill switch call; the console pages are still to come'
```
