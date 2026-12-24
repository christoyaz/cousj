# b28-offer-fixes

Seven "Offer a ride" faults of the 24 Dec deep check on M16 (B28).

## CHANGELOG

### Fixed

- B28: Offer a ride says why a quote failed and waits for it, moves a past draft day to today, names no time it would refuse, offers the campus list when none is chosen or the read failed and prefills the last campus. Android's Back with the campus list open now closes the list and keeps the draft.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B28  | Cloud thread (Claude Sonnet): fixed seven M16 faults of the deep checks, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B28 | Decided by Claude: M16's Next waits for the quote; Try again shows after a fault that passes (network, timeout, unknown, rate_limited, edge_blocked). A weekly draft left over midnight keeps its weekday. An error names no time outside the local window or on another Beirut day. | This note.       |
| Thu 24 Dec 2026 | B28 | Decided by Claude: with no campus in the link, M16 takes the member's newest active recent campus; a closed campus has its own sentence and the campuses are read again.                                                                                                             | This note.       |
