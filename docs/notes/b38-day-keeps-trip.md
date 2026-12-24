# b38-day-keeps-trip

B38, the trip day keeps its loaded trip when a re-read gets no answer (05 M36 States S-OFF and §9.1: the last loaded stops and times stay). Found by the deep check of the trip-day screens (24 Dec; `audits/screens-trip-day-24dec.md`, fault 1). Before, every read that failed, also one after a tap, replaced the whole day by the full-page error, so a bad moment on the network took away the pickup code, Navigate and Arrived.

Notes as built:

- `useTrip(tripId, { keepOnFailure: true })`, used by the trip day only, keeps the shown trip when a re-read gets no answer (`network`, `timeout`, `edge_blocked`, a fault read as `unknown`) and says so with a new `stale` flag, which a read that answers clears. A refusal of the server is an answer and still shows (a member suspended meanwhile: `account_inactive`, and `not_found`). A first read has nothing to keep and shows its error and Try again. Every other screen reads as before (found by the critique: a successful write whose re-read fails would otherwise look as if it did nothing, on screens that have no strip).
- Residual: no strip says that the day is not fresh yet (`stale` is read by nothing). That is the offline strip (fault 7), a later part. Until then a tap that went through but whose re-read failed leaves the old buttons until the next topic event, accepted tap or refocus (a repeated Start trip is answered from the first one, and a repeated Arrived is refused `invalid_state`: the server stays the backstop). A token the server refuses (a 401 or 42501 reads as `unknown`) also keeps the trip; a refused refresh signs the member out, which runs the boot gate again.
- The existing check "stays closed after Done when a failed read of the trip and Try again bring the day back" asserted the full-page error; it now asserts that the day stays (Close, no Try again) and the wrap-up stays closed. It checks more, not less.

## CHANGELOG

### Fixed

- Trip day: a read of the trip that fails no longer replaces the day by an error page; the last loaded day stays.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): a failed re-read keeps the loaded trip on the trip day. |
