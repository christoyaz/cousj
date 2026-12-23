# b32-post-my-request

B32 passenger side, part 2a: M24 "Post my request", the sheet over the results.

## CHANGELOG

### Added

- B32: "Post my request" on the search results (also when no driver matches): a short sheet with the trip, an optional note and one button; a post that works closes it and says "Request posted", a refusal stays in the sheet in words (too many open requests, too many today, too late, too far ahead). The Requests tab's Sent card for the pin comes next.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B32  | Cloud thread (Claude Sonnet): M24 post sheet, its write hook and the results bar (part 2a/3). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B32 | The two pin caps have their own texts (the open-pin cap names `pin.max_open_per_passenger` in `limit`; the daily cap is `private.rl_hit`'s, with a numeric `limit`, so any other `rate_limited` reads as the daily cap), since the generic "too many actions in a short time" would mislead. The sheet sends the searched point, label, day and time as M22 asked them: a post is the search, kept for drivers to find. | this note        |
