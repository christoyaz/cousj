# b91-saved-alert-flow

The e7-02 emulator flow: a saved ride alert, from "Alert me" to the results its inbox row opens. No flow can publish
a trip as another member part way through, so the Android lane adds a trigger to the local database that makes the
seeded trips new as the ride is saved. The statement was checked on the local stack (one alert). The flow itself has
not run on a device or an emulator.

## CHANGELOG

### Added

- B91: an emulator flow for the saved ride alert (e7-02), not yet run.

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B91  | Cloud thread (Claude Sonnet): the e7-02 flow, its runner inputs and the test. |
