# b38c-late-console

B38c part 3 (DS-10): the console decides a late-arrival contest. The Decide panel no longer calls a contest with no
booking unsupported when its subject is `late_arrival`: it offers uphold ("Mark stands") and void ("Mark voided"),
asks for no booking end (`bookingEndsFor` returns none for the subject), sends `p_booking_status` as a JSON null and the
one disputed mark of `pending_marks`, and says only the driver is told (`console.contests.decide.informedDriver`). Any
other contest without a booking is still unsupported. The contests filter lists `late_arrival` (its labels and reasons
were already in `en.json`). `parseDisputeResolution` now accepts `booking_status: null` (the answer of a late decision;
without it the console would show an error after a decision that was recorded), and `adminResolveDispute` widens
`p_booking_status` to null in its local argument type, as it does for the amount and the message. The queue and the detail
page say "None (a trip-level contest)" for the other party of a late contest (its `against_user_id` is null by design),
instead of "Deleted member". The detail page does not show `minutes_late` yet.

## CHANGELOG

### Added

- B38c: staff can decide a driver's late-arrival contest from the console (the contests filter lists it).

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): the console's Decide panel, filter, parser and client for a late-arrival contest. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical): the console decides a late-arrival contest with the same panel and `admin_resolve_dispute`, a null booking state and no booking-end choice; the detail page's display of `minutes_late` is left for the console's own contest-detail pass. | 06 §9.4          |
