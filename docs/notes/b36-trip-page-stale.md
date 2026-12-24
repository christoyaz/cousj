# b36-trip-page-stale

Found by the stale-screens read of 24 Dec (audits/stale-screens-24dec.md, faults 2, 3 and 5). The open trip page (M26)
now reads the trip again on the member's own notification signals and on a return to the front for every viewer (it
did so only for a requester, step ds03-break-fix's `useRequesterRefresh`): a new request reaches the driver's `user:`
topic alone, so the driver's "1 request waiting" row never showed while the page stayed open, and an event sent while
the app was away is never replayed. The result sheet (M40) reads again on a signal too, so "Under review" goes when a
contest is decided. One read per signal, none for one raised before the page opened, no polling.
The test "a driver's page does not [read on a signal]" of step ds03-break-fix was a wrong expectation for the request
row and is now "a driver's page does too".
A re-read that gets no answer keeps the page shown (`keepOnFailure`), so a signal or a return to the front while the
network is not back leaves the open page and the next trigger reads again.
As joined with step ds03-break-fix: the read after the member's own write keeps the page too, and a lost answer
shows the "Your change is saved." strip with Try again (05 §4.1 S-ERR). `useTrip`'s `reload` has no caller left.

## CHANGELOG

### Fixed

- A driver's open trip page shows a new request at once, the page reads again when the app returns to the front, and
  the result sheet shows a decided contest without reopening.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the trip page and the result read again on a signal, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (technical; the student and the PC manager have not seen it): 05 §7.2 lists any `notification.created` and the return to the front as refetch signals of `['trip', id]` and `['wrapUp', id]`, as built. | 05 §7.2          |
