# b85-money-rules

The test wallet's rules for late cancellations, no-shows and late arrivals (B85). Switched off.

## CHANGELOG

### Added

- B85: with the test wallet switched on, a late cancel pays the driver half, an absent passenger pays in full, and a late driver is paid half or nothing. Switched off.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B85  | Cloud thread (Claude Sonnet 5.6): money rules, tests first, reviewed by Claude. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full  |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Sun 27 Dec 2026 | B85 | Claude: the late-cancel fee is worked out by the release job (within a minute of the cancel), not inside `cancel_booking`. A wallet that closes while a late mark could still be contested counts the mark. A contest the passenger wins, or with neither claim right, returns everything. Owed before the switch goes on: a late half share is journalled as `release`, and contests over held money should be an admin's only. A trip to campus pays no sooner than 15 minutes after its arrival. | design 02 §6.12.4 |

## steps-status

```yaml
steps:
  B85:
    status: in-progress
    notes: 'The rules are in the release job, switched off. Owed: the wording each side reads.'
```
