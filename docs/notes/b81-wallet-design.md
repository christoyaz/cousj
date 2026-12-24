# b81-wallet-design

The design pass of extra 6, the wallet in TEST MODE (B81). Documents and boards only.

## CHANGELOG

### Added

- B81: the wallet's missing boards (M53, M54, M55, M55b, M56b, C16, C17) and the X6 section of the design review log.

## AI-USAGE

| Date            | Step | What was done                                                                                                              |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B81  | Cloud thread (Claude Sonnet 5.6): checked the wallet design against `main`, drew the seven missing boards, sized the work. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                      | Recorded in full                          |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Thu 24 Dec 2026 | B81 | Claude: the wallet shows "(test)" after every amount; 05's and 03's call shapes become one (minor units, `enabled`, `bank_account`, `mock_card` with no picker); M55 filters from a menu. No second model has read these yet. | `docs/design/review-log.md`, X6-1 to X6-3 |
| Thu 24 Dec 2026 | B81 | Claude: new enum values get their own migration; every re-created function starts from its newest text on `main`; no X6 migration turns a wallet flag on, G-X6 does. No second model has read these yet.                      | `docs/design/review-log.md`, X6-4 to X6-6 |

## steps-status

```yaml
steps:
  B81:
    status: in-progress
    notes: 'Boards and decisions in the review log; the 3-person hallway test and the signature are owed.'
```
