# b38c-late-decision

B38c part 2b-2 (DS-10): staff decide a late-arrival contest. Notes as built: the migration
`20261222110000_b38c_late_decision.sql` lets `admin_resolve_dispute` take a trip-level `late_arrival` contest (part
2b-1 opens it): `uphold` confirms the driver's mark, `void` voids it. No booking state is fixed, so `p_booking_status`
must be null (a state is `invalid_input`), and `p_marks` must list exactly the disputed mark with the matching answer
(`confirm` for uphold, `void` for void). Only the driver is told (`contest.resolved`, outcome `not_accepted` for
uphold, `accepted` for void); passengers are not. The contest is audited as `dispute.resolve`, idempotent on the
client request id, refused to a party and to a non-staff member, and still decidable when the opener's account is
gone (`opened_by` null). Every other subject keeps its rules: a booking state is still required, and the early
`required` check reads the dispute's subject first. `admin_get_dispute` lists the disputed late mark in
`pending_marks` and adds `minutes_late` to `reliability_event`, which is what the console needs to answer. The two
public functions are main's bodies with those lines changed; `private.resolve_late_contest` holds the new decision.

Not here (the console and app threads): the Decide panel still hides itself on a contest with no booking
(`DecidePanel.tsx`), `decide.ts` offers no booking end for `late_arrival`, the contests filter does not list the
subject, the labels lack `late_arrival` and its reasons, and `adminResolveDispute`'s generated type rejects a null
booking state (cast, as for the amount). Until that lands staff can decide through the RPC only.

## CHANGELOG

### Added

- B38c: staff can decide a driver's contest of a late-arrival mark (uphold or void), and the driver is told the
  outcome.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): `admin_resolve_dispute` and `admin_get_dispute` for the trip-level late contest. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical): a trip-level late-arrival contest is decided with `admin_resolve_dispute` and a null booking state (no booking is frozen, so none is fixed), not a new RPC and not a dummy state; the marks argument must still list exactly the disputed mark so the console's call shape is the same. Only the driver is told the outcome, as only the driver's mark is at stake before X6. 03 §3.12 says so. | 03 §3.12, 06 §9.4 |
