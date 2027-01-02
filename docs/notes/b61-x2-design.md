# b61-x2-design

X2's design pass. Documents only; of X2, only the See live traffic button is built (B64, switched off).

## CHANGELOG

### Changed

- B61: design pass for traffic (X2) around CoUSJ's own data, with no outside provider.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B61  | Cloud thread (Claude Sonnet): X2 design pass; critique by Opus.                        |
| Sat 26 Dec 2026 | B61  | Cloud thread (Claude Sonnet): rewritten around our own traffic data; critique by Opus. |
| Sat 2 Jan 2027  | B61  | Cloud thread (Claude Sonnet): brought the unmerged design to main; critique by Opus.   |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                  | Recorded in full                  |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Sat 26 Dec 2026 | B61 | Decided by Claude (design, waiting for that yes): the live pace is a warning word only and changes no ETA; one combined ratio per campus and direction from at least 3 drivers, redone every 5 minutes and removed when fewer contribute. | docs/design/extras/B61-traffic.md |

## steps-status

```yaml
steps:
  B61:
    status: planned
    notes: 'The own-traffic design is on main (docs/design/extras/B61-traffic.md); no building beyond the B64 button before the student says yes.'
```
