# b71-waiting-cap

A member whose seat request is still waiting is shown no more than the amount they saw when asking
(`private.trip_price`), as acceptance can lock no more. Before, a dearer fuel table or a smaller roster showed them
more; only the app capped it.

## CHANGELOG

### Fixed

- A waiting seat request no longer shows a cost share above the one it was sent with (switched off with prices).

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B71  | Cloud thread (Claude Sonnet 5.6): the server caps a waiting request's cost share. |
