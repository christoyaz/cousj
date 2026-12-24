# b38-day-marks-and-taps

B38, the second part of the trip-day fixes of the deep check of 24 Dec (`audits/screens-trip-day-24dec.md`; the first is `b38-day-keeps-trip`). Faults 2 to 9, 13 and 15 of that list.

Notes as built:

- A mark and my result show while the trip still runs (faults 5, 6, 9; 05 M39 Accept, M40, §6.8). `WrapUpHost` takes `early` beside `absent`: the sheet opens for a passenger marked absent on the trip day itself (not only through a notice), for a passenger whose own seat is done while the trip goes on for the others, and, from a notice, for a driver whose « Driver didn't come » waits for a contest or is under review (`TripRoute`). The title mid-trip says what it is for the side that was marked (by the mark's `by`, not by the seat's state): « Marked as absent » for a passenger, a new « A passenger says you didn't come » for a driver, a new neutral « The trip is still under way » for a mark the viewer gave or for any other seat under review, and the usual arrival title for a seat dropped off. The driver's mid-trip sheet lists only the seats that have an outcome, not the riders still ahead. A driver on M36 itself is not interrupted by a sheet while driving: the notice opens it. Fault 12 (a passenger dropped off, from the `arrival.recorded` notice) stays as built.
- The quick replies wait for the network like the arrival taps (fault 3; 05 §9.1): they go through the tap queue (`quiet`: its delivery does not read the trip again). « I've arrived » takes back a « Driver didn't come » that still waits on the phone (fault 2; the coordinator's decision, 03 BK-6/BK-8); a report that was already sent is never taken back.
- Seats marked absent, reported or under review no longer read « On the way · live » (fault 4; 04 §5.1): no live line for them.
- The trip day says offline with its loaded trip kept (fault 7; 05 §4.1, S0-70): `OfflineNotice` in both peeks. The `stale` flag of `useTrip` (previous part) is not read yet.
- A live session that never sent a position reads stale after 45 s, counted from the session's first sight (fault 8; the coordinator's decision: the design wins). The test that pinned the old behaviour (`never says "last position" before any position arrived`) now asserts the design, and the restart test checks it too: the check is stricter.
- A contest decided since (the mark confirmed or voided) no longer reads « Under review » on the phone that sent it (fault 13; 03 §3.12).
- Residual (low): the stale line reads « Last position N s ago » also for a session that never sent a position, counted from when this phone first saw it, so a passenger who opens the day late sees a shorter silence than there was; the 45 s rule is the design's, only the wording is not exact.
- The late line is announced to a screen reader when it first shows and when it moves by 2 min or more from the last announced time; smaller drifts add up (fault 15; 05 M36 A11y).

- The trip day and its Navigate page show the loading placeholder after 300 ms, and a Back on the failed page (05 §4.1 S-LOAD and S-ERR; the states check of 24 Dec, rows 5 and 6): `DayStatePage` draws the Back over the `Skeleton` or the `ErrorState` of `TripDayRoute` and `NavigateRoute`, which have no stack header. Two new keys, `tripday.loading.screen` and `tripday.navigate.loading.screen`.

Not in this part: fault 10 (the server refuses `get_trip_wrap_up` for a cancelled trip: its own database part), fault 11 (the result sheet's height: `step/b102-sheets-joined` wraps every sheet in a scroll view), fault 14 (the "Estimate without live traffic" label: low, with X2 off the only source is an estimate; needs the `src` of the live time carried to the screen).

Open design questions (left as they are): S0-116 says the contest sheet has no clock deadline while M41 "Shows" and the code have one; a suspended member may contest by 03 §4.7 but `get_trip_wrap_up` refuses them (`assert_active_member`).

## CHANGELOG

### Fixed

- Trip day: a mark and a result show while the trip still runs; quick replies and « I've arrived » wait for the network and keep to their order; no live line for a seat that may not watch; an offline strip; a live session without a position reads stale after 45 s; the trip day and Navigate show a loading placeholder and a Back on a failed read; a decided contest no longer reads under review; the late line is read out only for changes of 2 min or more.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the trip-day faults 2 to 9, 13 and 15 of the 24 Dec check. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                          | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B38 | Decided by the coordinator (technical; not the student's): « I've arrived » takes back a « Driver didn't come » that still waits on the phone, as both cannot be true; a report already sent is never taken back. | 05 M36           |
| Thu 24 Dec 2026 | B38 | Decided by the coordinator (technical; not the student's): the design wins for the live line: 45 s without a position reads stale, also when none ever came; the test that pinned the old reading is changed.     | 04 §5.7          |
