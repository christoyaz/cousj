# b30-time-window

M23 names the time window the server searched (its empty line, "No driver matches yet for 07:30 – 08:30 …") from the setting `match.time_window_min`, not from a fixed 30 minutes in the app (04 §2.5). A small read, `get_search_time_window()`; `search_trips` and `search-trips` are unchanged, so the search's speed is unchanged too.

## CHANGELOG

### Fixed

- Search results name the time window the server really searched.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B30  | Cloud thread (Claude Sonnet): the searched time window on search results. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full                                                |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Thu 24 Dec 2026 | B30 | Decided by Claude (technical): the searched window reaches the app through a new read, `get_search_time_window()`, not inside the `search-trips` answer (04 §2.5). The setting is staff only, so the function would need the same new database read; the app's parser refuses an unknown key in the answer, so older builds would have lost the refined ranking; and the app's own `search_trips` fallback gets the window too. The setting's visibility is unchanged; only the number leaves. | `supabase/migrations/20261224219000_b30_search_time_window.sql` |
