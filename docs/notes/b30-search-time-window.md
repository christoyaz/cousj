# b30-search-time-window

"Where to?" offered times after 22:59 and before 05:00, which `search_trips` refuses: the member got an error.

## CHANGELOG

### Fixed

- B30: the search says when a time is outside 05:00 to 22:59, its time picker opens inside it, and late in the evening it starts on tomorrow.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B30  | Cloud thread (Claude Sonnet): the search keeps to the local time window, tested. |
