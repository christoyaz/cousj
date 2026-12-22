# b38c-late-contest

B38c part 2b-1 (DS-10): the driver contests a late-arrival mark. Notes as built: the migration
`20261222090000_b38c_late_contest.sql` adds `late_arrival` to `dispute_subject` and lets `open_contest('late_arrival')`
through for the trip's driver, with the reasons `accident_or_emergency`, `road_closure`, `police_check` and `other`
(the no-show reasons stay refused for it, and the late reasons for the no-shows). The call takes any booking of the trip
(the app sends the seat it shows), finds the driver's one `late_arrival` mark of that trip and, while it is `pending`
and inside `contest_until`, opens one trip-level dispute (`booking_id` null, `against_user_id` null, window = the mark's)
and sets the mark `disputed`, so the 24 h job leaves it. A second contest is `invalid_state` (also after a withdrawal),
a closed or confirmed mark `too_late`, a trip with no mark `invalid_state`, the passenger `forbidden`. Staff get
`staff.contest_new`; the passengers get nothing, and no conversation is held. `withdraw_contest` needed no change: it
returns the mark to `pending`. `get_trip_wrap_up`'s `late` gains `mark_status` (pending, disputed, confirmed), so the
sheet can tell "Contest" from "Under review". `payment` stays `not_available` until X6.

Known edges (Opus round 1, 22 Dec): (1) while a contest is open the trip stays `arrived`, because the completion job
waits for the dispute; it ends only by a withdrawal until part 2b-2 lands, so land that soon. (2) A disputed mark is not
re-evaluated: `evaluate_late` touches only `pending` marks, so the 15-minute replacement (T-LATE-5, still to build) must
also handle a `disputed` one. (3) Every seated passenger can read the trip-level dispute row, including the driver's
note (02 §6.8.2's policy, unchanged), so the app should tell the driver before they type. (4) Any seat of the trip,
a cancelled one too, is accepted as the booking argument.

Not here (part 2b-2, saved in `/mnt/project-files/lanes/B38c-late-contest/part-2`): `admin_resolve_dispute` for a
trip-level contest (uphold confirms the mark, void voids it, no booking state) and `admin_get_dispute`'s
`pending_marks`. Until it lands a contest can be opened, listed (`/contests` filters it) and withdrawn, not decided.
Not here either, for the app and console threads: `packages/schemas` `trip-incident.ts` still lists the two no-show
subjects and reasons only; the console's Decide panel hides itself on a contest with no booking, and its subject filter
should offer `late_arrival`; the wrap-up parser (`trip-day-reads.ts`) ignores `mark_status`.

## CHANGELOG

### Added

- B38c: the driver can contest the trip's late-arrival mark within 24 h (`open_contest('late_arrival')`), and the
  wrap-up says whether the mark is pending, under review or confirmed.

## AI-USAGE

| Date            | Step | What was done                                                                                                |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): `open_contest` for `late_arrival` (trip-level dispute), wrap-up `mark_status`. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical): a late-arrival contest is one trip-level dispute on the trip's mark (03 §3.10, §3.12), not one per booking. The bookings stay `completed` (no hold exists before X6), no conversation is put on `legal_hold` (the evidence is the arrival events and the stored late figures, never a chat), and the passengers are not sent `contest.opened` while nothing is held for them (X6 adds it with the holds); staff are told `staff.contest_new`. The decision (uphold or void, no booking state) is part 2b-2. 03 §3.12's Opening line says so. | 03 §3.12, §4.7   |
