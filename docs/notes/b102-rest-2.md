# b102-rest-2

Loading, failed re-read and refusal states of the Requests tab and one request (ported from the B102 screen states
and B33's live lists, which had not landed).

## CHANGELOG

### Fixed

- B33: the Requests tab reads again on a new notification and when the app comes back, and an expired request leaves
  it at its expiry.
- B102: a failed re-read keeps the shown requests under "Couldn't refresh."; a refused Withdraw says why; a request
  shows a skeleton while it loads.

## AI-USAGE

| Date            | Step | What was done                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B102 | Cloud thread (Claude Sonnet): ported the unlanded request states, tests first. |
