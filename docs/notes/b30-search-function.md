# b30-search-function

B30 part 2b, the Edge Function `search-trips` (04 §2.5, 03 §4.4), on part 2a's ranking. Nothing calls it yet (2c switches the client). Of the server's refined ranking: 1a, 1b-i and 1b-ii (the refine), 2a the ranking, 2b this, 2c the client.

Notes as built:

- `POST /functions/v1/search-trips` with the member's token and `{direction, campus_id, pin: {lat, lng}, local_date, local_time}`; exactly those keys, a body of at most 4096 bytes, else `invalid_input` (400) before any call. It holds **no service key**: it calls `public.search_trips` with the member's token (PostgREST checks the token, SQL does the rest, so the rules of 08 V-1 to V-9 stay in the database), then (within 2 s) one `trip-quote` `refine` for the first ten rows (`match.refine_top_n`) with the same token, then ranks with `rank.ts`. Answer `{mode: 'refined' | 'estimates_only', results}`.
- A refusal of `search_trips` (`not_found`, `rate_limited`, `account_inactive` …) is passed through with its four fields. Rows are checked (at most 20, uuid ids, unique, integer `time_delta_s`, a `departure_at` string); anything else is a fault (500 `internal`).
- Any failure of the refine (a non-2xx answer, 404 because trip-quote is not deployed, 429, not JSON, a wrong shape, an id that was not asked, a network fault, a stall past 4.5 s) gives `estimates_only`: the rows byte for byte as `search_trips` gave them (04 §2.9). With no rows there is no refine call. Logs say only `ok`, `ok_estimates_only`, `refused`, `invalid_input` or `internal` and a status: never a coordinate, a trip or a member.
- `supabase/config.toml`: `[functions.search-trips] verify_jwt = false`, like the other member-facing functions: the member's token goes to PostgREST on both calls, which is the one check; no key but the publishable one is read (`SUPABASE_PUBLISHABLE_KEY`, or the first of `SUPABASE_PUBLISHABLE_KEYS`).
- Time: `search_trips` gets 2 s and the refine 4.5 s, so the function answers inside the 7 s the client gives it (`SEARCH_FUNCTION_TIMEOUT_MS` in 2c; the app's whole search is 10 s) and the client can still read the RPC. Accepted low: the departure tie-break compares milliseconds, so two departures that differ only below a millisecond fall to the trip id; departures are minute-aligned (B28).
- Not built here, flagged: the list's "Detour estimated" caption in `estimates_only` (04 §2.9) and the returned `match.time_window_min` (04 §2.5) need a screen and an i18n key. Evidence: `search_trips` took 45 ms cold and 2.7 ms warm on the local 12-trip demo seed (`/mnt/project-files/lanes/B30/search-trips-timing-23dec.md`); the function's p95 (04 §2.8, 800 ms warm) needs staging with OSRM and the load test B101. Until 1a, 1b-i and 1b-ii are deployed the refine answers 404 and every search is `estimates_only`: today's search.

## AI-USAGE

| Date            | Step | What was done                                                                 |
| --------------- | ---- | ----------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B30  | Cloud thread (Claude Sonnet): the search-trips Edge Function, no service key. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B30 | Decided by Claude (technical): search-trips holds no service key and calls trip-quote's refine as the member over HTTP; any refine fault returns search_trips' rows untouched (`estimates_only`), so a search never depends on the refine or on OSRM. | 04 §2.5          |
