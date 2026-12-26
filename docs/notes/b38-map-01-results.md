# b38-map-01-results

B38: map-01 part 2, the passenger's two map screens (M23 results, M26 trip detail) on the phone flows.

## CHANGELOG

### Added

- B38: the phone flow `map/sheet-heights-results.yaml` (map-01, part 2): on M23 and M26 the sheet goes peek, half, full, peek by its handle button only, with the pinned action visible at every height. It has never run on a device.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B38  | Cloud thread (Claude Sonnet): map-01 part 2 (M23 and M26 sheet heights) as a Maestro flow. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                           | Recorded in full                            |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Fri 25 Dec 2026 | B38 | Decided by Claude: M23 and M26 go in a second flow file, not in `sheet-heights.yaml`, because they need a passenger and a search day, while part 1 runs as the seeded driver and is `core`; part 2 is not `core` (a value and a state are needed). | docs/design/05-mobile-app.md §19.2 (map-01) |

## steps-status

```yaml
steps:
  B38:
    status: in-progress
    notes: 'map-01 flow parts for M23 and M26 written (never run on a device); the URL logger of day-02 is on step/b38-nav-url-logger, a workflow-file change that waits for a merge by the student or the PC manager; day-01, day-02, arr-01, arr-02 runs and the S-NAV-1 spike owed.'
```
