# b37-every-monday-flow

The phone flow for a weekly seat: search with "Every week", ask, and the driver accepts (B37, DS-03, DS-04).
Not run on a device. It is not in the core suite, because on some dates (20 to 28 Dec 2026, among others) the
weekly trip has no day inside the search's seven days.

## CHANGELOG

### Added

- B37: a phone flow for asking a weekly seat and accepting it.

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                              | Recorded in full  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Fri 25 Dec 2026 | B37 | Decided by Claude: the weekly seat phone flow is tagged find, not core. Over the closure its trip day is past the search horizon, and a flow that cannot pass would turn nightly red. | the flow's header |

## AI-USAGE

| Date            | Step | What was done                                             |
| --------------- | ---- | --------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the weekly seat phone flow. |
