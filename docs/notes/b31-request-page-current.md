# b31-request-page-current

The page of a seat request stays true to the server (found by the second reading of DS-03).

## CHANGELOG

### Fixed

- B31: a waiting seat request's page reads the trip again when the driver answers while it is in view, and when the app comes back to the front, also when it came while the page was still reading.
- B31: withdrawing a request that was already answered says so and shows the trip as it is now.
- B31: asking again for a trip already asked for closes the sheet and shows the waiting request.

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B31  | Cloud session (Claude Opus): tried to break DS-03 on the local stack; fixed the request page's stale state. |
