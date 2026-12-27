# b84-hold-release

The test wallet sets a booked seat's price aside and pays or returns it (B84). Switched off.

## CHANGELOG

### Added

- B84: with the test wallet switched on, booking a seat holds its price, a completed ride pays the driver and a cancelled one returns it. Switched off.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B84  | Cloud thread (Claude Sonnet 5.6): hold and release, tests first, reviewed by Claude. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| Sun 27 Dec 2026 | B84 | Claude: the hold is a trigger on a new booking and the release a job that reads how the seat ended, so no booking, cancel or arrival function is re-created. A short balance refuses the booking (`insufficient_funds`) instead of 03 §3.19's returned outcome, which would re-create the accept. Weekly renewals pay nothing yet. Until B85 a late cancel returns everything, and no-show, driver no-show, disputed and late-arrival seats stay held. | design 02 §6.12.4 |

## steps-status

```yaml
steps:
  B84:
    status: in-progress
    notes: 'Hold at booking and release or return by the job, switched off. Owed: the balance and Top up screens, the wording for each side, the returned accept outcome, renewals.'
```
