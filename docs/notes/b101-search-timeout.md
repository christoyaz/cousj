# b101-search-timeout

B101, from the 04:57Z staging burst (20 members searching at once through the `search-trips` function: 14 answered 200 in 0.76 to 2.07 s, 3 with estimates only, 3 answered `500 {"message":"internal"}` after 2.25 to 2.32 s). The 2,000 ms limit on the function's `search_trips` call throws a `TimeoutError`, and the handler's catch-all turned every error into `internal`, so a slow database looked like a bug and the log could not tell them apart (a test shows the old behaviour: a stalled call gave a bare 500). Now a stall of the call or of reading its answer is `504 upstream_timeout` (a new code of design 03 §1.3, with `errors.upstream_timeout`), the log line names the kind (`upstream_timeout`, or `internal_<error class>`; never a text, a value or a pin), and the app does not read the direct RPC after that 504, so a burst is not asked twice. Every other failure of the function still falls back to the RPC; tests (hook and api-client) show a 500 `internal` is read from the RPC in the same turn, a stalled function waits at most 7 s of the app's 10 s, and a spent search limit is shown, not retried. The limit itself is not raised. What queued in the burst (the workers booted in about 0.2 s) is not proven.

## CHANGELOG

### Fixed

- Search: a search the server cannot finish in time now says the server is busy (and the app does not ask the database a second time at once) instead of failing as an internal error; the function's log tells the two apart.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): search-trips timeout code, fault kinds, fallback proofs. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                             | Recorded in full                          |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Thu 24 Dec 2026 | B101 | Decided by Claude: a function's own time-out is `504 upstream_timeout` (new code, 03 §1.3), not `500 internal`; the app does not fall back to the RPC after it (a retry by the member instead), because the RPC would ask the same slow database and double a burst. The alternative, a jittered fall-back, was left out: it still adds a call per failure. The limit is not raised. | docs/design/03-domain-logic.md §1.3, §4.4 |
