# b83-wallet-screens

The phone screens of the test wallet: Wallet (M51) and Held amounts (M54), behind `features.wallet`.

## CHANGELOG

### Added

- B83: the app shows a demo member their test balance and held seats, marked TEST MODE, while `features.wallet` is on.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B83  | Cloud thread (Claude Sonnet 5.6): the wallet's client calls and screens, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B83 | Claude: M51 ships without Top up, Withdraw and History, which are not built yet; an entry does not open (no `get_wallet_entry` yet); the limits row waits for the limits. | 05 M51           |
