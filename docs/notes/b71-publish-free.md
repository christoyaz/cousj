# b71-publish-free

Two gaps of the publish price sheet. `features.pricing` stays off.

## CHANGELOG

### Fixed

- B71: a driver whose car was rejected can publish with prices on (as a free ride); the price sheet opens "How is this calculated?".

## decisions-log

| Date            | Id         | Decision                                                                                                                                            | Recorded in full                 |
| --------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Mon 28 Dec 2026 | B71-PUB-01 | A rejected car's driver is sent as `free` without a sheet, as a driver with no car is: the server takes no other mode, so there is no choice.       | docs/design/x3-pricing-impact.md |
| Mon 28 Dec 2026 | B71-PUB-02 | The publish sheet's receipt leaves the fuel date out: the preview names no source, so "official" or "entered" cannot be claimed without a new read. | docs/design/x3-pricing-impact.md |

## AI-USAGE

| Date            | Step | What Claude did                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B71  | Rejected car publishes as free; "How is this calculated?" on the publish sheet. |
