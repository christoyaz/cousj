# b36-maestro-trips-flows

B36 and the demo scenes DS-02, DS-05, DS-08, DS-09: seven phone flows for the Android run. None has run on a device yet.

## CHANGELOG

### Added

- Phone test flows: trips-01 (the driver edits, the passenger reviews the change and cancels for free), trips-02 (a late cancellation shows the server's terms), trips-03 (a driver's late cancellation needs a reason and the passenger sees it), pub-02 (a weekly trip and its return), chat-02 (a read-only chat), safe-01 (report with the chat attached, and block), notif-01 (the inbox opens the right screen and clears the badge). The single-persona passenger flows sign in as their own persona (the two-sided trips flows take `TRIPS_SIDE` and `MAESTRO_PERSONA_USERNAME`); `notif-01`, `chat-02` and trips-03 stay out of the `core` suite. By hand, `CLEAR_CHROME=yes` (an emulator only) clears Chrome's data at sign-in when the persona changes.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): wrote seven Maestro flows and one sub-flow; none run, ids read in code. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full           |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude: req-02 (auto-withdraw) is not written, because the seed has no sibling pair: christelle.saliba's two requests (U05 and U08) are on different days, and 03 RQ-4 makes siblings only the same passenger's pending requests with the same direction and the same local date. It needs a seed change (two requests of one passenger on the same day, e.g. U07 and U10, day 3), which waits for a go. | e2e/maestro/trips/ (flows) |
| Thu 24 Dec 2026 | B36 | Decided by Claude: `chat-02`, `notif-01` and trips-03 are not tagged `core` for now, although 05 §19.2 lists the first two there: the Android lane resets the data before each flow, and they need an earlier flow's row, a time of day, or less than 220 s after the reset.                                                                                                                                        | e2e/maestro/ (headers)     |
