# b81-wallet-design

The design pass of extra 6 (B81), written 24 Dec and never merged, brought to main and cut to what still holds.
Documents and boards only.

## CHANGELOG

### Added

- B81: the wallet boards (M53, M54, M55, M55b, M56b, C16, C17) and the X6 section of the design review log, marked
  against what was built. The signature is owed; the hallway test is not done.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B81  | Cloud thread (Claude Sonnet): checked the wallet design against `main`, drew the seven boards, sized the work. |
| Sat 2 Jan 2027  | B81  | Cloud thread (Claude Sonnet): compared the unmerged pass with the wallet as built; critique by Opus.           |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                   | Recorded in full                |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Thu 24 Dec 2026 | B81 | Claude: every amount reads "(test)"; amounts are `*_minor`; new enum values get their own migration; no build step turns a wallet flag on.                 | `docs/design/review-log.md`, X6 |
| Sat 2 Jan 2027  | B81 | Claude: only the parts of the 24 Dec pass that match the built small wallet are kept as decisions; the rest is marked not built. The signature stays owed. | `docs/design/review-log.md`, X6 |

## steps-status

```yaml
steps:
  B81:
    status: in-progress
    notes: 'Design and boards on main, cut to what was built; signature owed; hallway test recorded as not done (the student, 26 Dec).'
```
