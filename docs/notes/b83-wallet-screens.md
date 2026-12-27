# b83-wallet-screens

The phone screens of the test wallet: Wallet (M51), Held amounts (M54), History (M55) and Profile's row, behind `features.wallet`.

## CHANGELOG

### Added

- B83: the app shows a demo member their test balance, held seats and history, marked TEST MODE, while `features.wallet` is on.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B83  | Cloud thread (Claude Sonnet 5.6): the wallet's client calls and screens, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B83 | Claude: M51 shows History only, since Top up and Withdraw are not built; an entry does not open (no `get_wallet_entry` yet); History has no filters; the limits row waits for the limits. Profile's row shows the balance. | 05 M51           |
