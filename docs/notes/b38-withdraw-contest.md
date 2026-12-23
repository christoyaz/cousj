# b38-withdraw-contest

B38, the member who opened a contest can take it back from the wrap-up (05 M41 lists `withdraw_contest(dispute_id)` as a write; it had an api-client call and no screen). Found by the step check of 23 Dec.

Notes as built:

- Part 2 of 2 (part 1, `b38-contest-read`, is the read and the view model). `WrapUpHost` reads the contests while a seat is under review (`disputed`, or the driver's late-arrival mark `disputed`) or a mark still offers a contest (a withdrawn row must hide that link), or this phone sent a contest (it may have been taken back with the answer lost, or elsewhere), and again after each read of the result. A failed read is no list: no withdrawal button and the contest link stays (the server refuses a repeat with `invalid_state`). A passenger never gets a button for the driver's contest of a "driver didn't come" report, and nobody for a contest the system opened (the server would answer `forbidden`).
- The withdrawal is final: the server allows one contest per mark, ever (`open_contest` and `open_late_contest` refuse a mark that has any dispute; pgTAP 39 and 74 pin it), and past `contest_until` the mark becomes `confirmed` at once. So `WrapUpSheet` asks once ("The mark goes back as it was and you cannot contest it again. If the time to contest is over, it counts at once.", "Yes, withdraw it" / "Keep the contest"; the confirm button stays on the seat, busy, while the write runs), then sends `withdraw_contest` (`useWithdrawContest`, 10 s, a second tap while it runs sends nothing). On success the phone remembers the contest as withdrawn (no contest link on that mark even before the next read), forgets that it was "sent from this phone" (the seat reads as the server has it, not "Under review"), and moves the focus to the title; the result is read again. A refusal shows above the seats and the button stays.
- No migration, no matrix change, no new string outside `wrapup.withdraw*`. Design 05 M41's "Not built" line is corrected in this PR.
- Nothing was seen on a device.

## CHANGELOG

### Added

- B38: the member who contested a mark or a late arrival can withdraw the contest from the trip's result.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B38  | Cloud thread (Claude Sonnet): "Withdraw the contest" on the wrap-up, test-first, client only. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B38 | Decided by Claude (product, B38 leftovers): Withdraw is offered only to the side that opened the contest, asks once because the server allows one contest per mark (the withdrawal is final and, after the window, the mark counts at once), and a withdrawn mark shows no contest link. | 05 M41           |
