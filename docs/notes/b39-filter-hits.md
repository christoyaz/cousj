# b39-filter-hits

The word filter counts its refusals, files an automatic report and caps them (B39; 08 §9.4).

## CHANGELOG

### Added

- B39: a member whose messages the community rules refuse three times in 24 hours is reported to moderators automatically; after ten refusals, free text waits until the day has passed (quick replies still go).

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B39  | Cloud thread (Claude Sonnet): the word filter's hit counter, automatic report and refusal cap, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B39 | Decided by Claude: (1) the filter's refusal is returned with `response.status` 400 and PostgREST's error body instead of raised, because a raised error rolls the hit counter back. (2) Hits are counted in `private.rate_limit_counters` (`filter_hit@60`, one row a member a minute, a sliding 24 h), so no new field about a member. (3) The automatic report has no reporter, category `inappropriate_message`, no refused text, at most one a day and none while one is open. (4) After 10 refusals in 24 h all free text answers `rate_limited`, listed or not, so the list cannot be probed; quick replies still go. (5) The edge refuses a query string on `send_message`: a `select` cast in the URL would otherwise fail after the function ran and roll the count back (review round 1). (6) A resend of one refused line (same `client_msg_id` and text) is one hit. | design 03 §4.8, 08 §9.4 |
