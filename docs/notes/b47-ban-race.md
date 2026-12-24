# b47-ban-race

A suspension or ban that commits while the member's own create call waits now refuses that call (B47).

## CHANGELOG

### Fixed

- B47: a suspension or ban that happens while a member is publishing a trip, asking for a ride or posting a pin now stops that action.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B47  | Cloud thread (Claude Sonnet): concurrent-session review of the core database calls; this fix. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                 | Status           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B47  | Decided by Claude (technical): the account check after the wait is a BEFORE INSERT trigger on four tables, not a line in each call, so a re-created call cannot drop it. | Recorded in full |
