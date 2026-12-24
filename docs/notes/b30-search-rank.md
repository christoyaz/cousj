# b30-search-rank

B30 part 2a, the pure ranking module of the `search-trips` Edge Function (04 §2.4, 04 §2.5), not wired to any call yet. Of the server's refined ranking: 1a, 1b-i and 1b-ii (the refine), 2a this, 2b the function that calls it, 2c the client switch.

Notes as built:

- `supabase/functions/search-trips/rank.ts` holds `rankRows(rows, answer, asked)`: the rows `search_trips` gave, the answer of trip-quote's `refine` mode (or none) and the ids that were asked. Without rows the result is `refined` with none; without an answer, with an `estimates_only` answer or with no asked ids it is `estimates_only` and the rows exactly as given, in their order (04 §2.9). Otherwise the first-ten rows are re-sorted by the refined detour (a whole bucket), then `|time_delta_s|`, `departure_at` and `trip_id` (04 §2.4); a candidate the refine leaves out (over `match.max_detour_s`, no route, not visible) is dropped; the rows past the first ten keep their estimate and follow in the original order.
- A refined row is a copy with `detour_s`, `detour_min_display` and `breaks_promise` added; `est_detour_s`, `est_pickup_eta_at` and every other field are untouched, and the input is never mutated. An id the refine returns twice counts once (the first wins); an id that was not asked is ignored. Nothing here reads a position, a stop or a distance: it ranks numbers and flags it was given.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B30  | Cloud thread (Claude Sonnet): the pure refined-ranking module of search-trips, not wired. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                         | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B30 | Decided by Claude (technical): part 2 split in three (ranking, function, client) to keep each pull request near 600 hand-written lines; a candidate the refine leaves out is dropped, the rows past the first ten follow in search_trips' order. | 04 §2.4          |
