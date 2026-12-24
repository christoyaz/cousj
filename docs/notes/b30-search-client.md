# b30-search-client

B30 part 2c, the client side of the refined search: `parseSearchAnswer` in `@cousj/schemas` and the function-first switch of `searchTrips` in `@cousj/api-client`. Of the server's refined ranking: 1a, 1b-i and 1b-ii (the refine), 2a the ranking, 2b the function, 2c this. It works before the function is deployed: the client falls back to the RPC.

Notes as built:

- `searchTrips` calls the `search-trips` function first when the client has `functions` (a SupabaseClient does), with `{direction, campus_id, pin: {lat, lng}, local_date, local_time}`, and reads `{mode, results}` with `parseSearchAnswer` (a strict object; every row must be of the campus and direction asked). The function has its own limit, `SEARCH_FUNCTION_TIMEOUT_MS` (7 s, inside the app's 10 s for a whole search): a stall past it hands over to the RPC under the caller's signal. If the function cannot be used (not deployed, a fault, text instead of JSON, a malformed answer, a row of another campus or direction, the limit) it reads the `search_trips` RPC as before and the RPC's own errors are the ones the caller sees. A refusal the function passed through (a 4xx whose body is one of the design 03 §1.3 codes) is returned as it is, not repeated against the RPC (it would count against the member's limit twice); a platform or gateway 4xx has no such body and falls back. An aborted search is not retried. With no `functions` on the client the call is exactly as before. The return type is unchanged.
- `SearchTrip` gains optional `detourS`, `detourMinDisplay` and `breaksPromise` (the row schema takes `detour_s`, `detour_min_display` and `breaks_promise` all three or none). The passenger's card shows no detour (S0-58), so no screen changes; the list order is the server's.
- Design 03 and 04 are not edited here: the lines they need name part 1's refine and land with it (the as-built lines of 2b's function are in its note). Not built: the "Detour estimated" caption and the `match.time_window_min` field (04 §2.5, §2.9) need a screen and an i18n key.

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B30  | Cloud thread (Claude Sonnet): the client switch to the search-trips function. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                          | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B30 | Decided by Claude (technical): the client reads the search-trips function first and falls back to the search_trips RPC on any failure, so a search never depends on the function. | 04 §2.5          |
