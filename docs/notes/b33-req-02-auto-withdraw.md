# b33-req-02-auto-withdraw

B33: flow req-02, a passenger's other pending request is withdrawn once a driver accepts one.

## CHANGELOG

### Added

- B33: the phone flow `requests/auto-withdraw.yaml` (req-02) and its sub-flow `common/request-from-spot.yaml`: a passenger asks two drivers for a seat on one day, one driver accepts, and the other request shows "Withdrawn automatically: another request was accepted" (and the second driver's inbox says it was closed). It has never run on a device.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B33  | Cloud thread (Claude Sonnet): req-02 auto-withdraw as a Maestro flow with its sub-flow. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                          | Recorded in full                            |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Fri 25 Dec 2026 | B33 | Decided by Claude: req-02 sets its state up in the app (two requests by Rana Nassar through search, from the common spot Jal el Dib, which T1 and U05 both pass) and the demo seed is not changed: the seed test "never asks for a seat twice on one day and direction" has that as its title (02 §14.4), and a new seed row would change a demo scene's data. The flow is not `core` (a day that is not a Monday and three personas are needed). | docs/design/05-mobile-app.md §19.2 (req-02) |

## steps-status

```yaml
steps:
  B33:
    status: in-progress
    notes: 'Accept and decline built. Flow req-02 (auto-withdraw) is written and has not run on a device; req-01 passed on the emulator in android-e2e run 51633323061 (24 Dec, docs/rcm.yaml).'
```
