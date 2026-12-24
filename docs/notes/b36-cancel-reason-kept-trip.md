# b36-cancel-reason-kept-trip

A cancelled seat says why the driver cancelled, and a trip page keeps its trip when a later read fails (B36).

## CHANGELOG

### Fixed

- B36: a passenger's cancelled seat row shows the driver's reason when the server sends it (for a cancelled whole trip the server's part is still to come).
- B36: a trip page no longer turns into a full-page error when a later read gets no answer; it says it could not refresh, and after a change that worked, that the change is saved.

## AI-USAGE

| Date            | Step | What was done                                                                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet, Opus critic): the two worst faults of the second Offer a ride and My trips check, with failing tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude: a cancelled row shows the reason except "Other", which says nothing and is also how a block or a sanction reads (02 §7.1). The reason's free text is not shown (the list does not send it).                                                  | This note        |
| Thu 24 Dec 2026 | B36 | Decided by Claude: the trip page's error strip adds a second line, "This may not show your latest change.", or reads "Your change is saved." after a write that worked, so old values shown after a write are not read as a failure (adds to S0-71's one line). | This note        |
