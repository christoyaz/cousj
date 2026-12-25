# b38-nav-url-logger

B38: the test-only URL logger of the Navigate chooser (flow day-02), in the e2e builds only.

## CHANGELOG

### Added

- B38: in an e2e build (the e2e profile, and the Android e2e run's development build) the Navigate chooser records the link it would open and shows it as « Opened link: … » under the ribbon, so that the phone flow `day-02` can assert the Google Maps link; every other build still opens the link with the phone as before.

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the e2e URL logger (open-link, E2eUrlLog, e2eBuild flag), day-02 link assert. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Recorded in full                            |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Fri 25 Dec 2026 | B38 | Decided by Claude: the "test-only URL logger in the e2e profile" of day-02 is a recorder, not a log: an e2e build (the e2e profile or the Android e2e run's development build, `extra.e2eBuild`, never staging or production) opens no link and shows the last link under its ribbon; the flow reads that line. Nothing is logged, stored or sent, so the no-coordinate-in-a-log rule holds. The selector check takes the four fixed pieces of the Google Maps link from its allow list (a URL is not app text). The dev server of the Android e2e run gets `COUSJ_E2E_BUILD` too, since the dev client reads its config from it. | docs/design/05-mobile-app.md §19.2 (day-02) |

## steps-status

```yaml
steps:
  B38:
    status: in-progress
    notes: 'The URL logger of day-02 and map-01 part 2 (M23, M26) are written as phone flows and never run on a device; day-01, day-02, arr-01, arr-02 runs and the S-NAV-1 spike owed.'
```
