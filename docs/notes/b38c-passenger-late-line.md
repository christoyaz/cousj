# b38c-passenger-late-line

B38c part 5 (the student's decision of Tue 22 Dec 2026, "passengers keep seeing that the mark is contested and its
result"): the passenger's wrap-up line for a late seat now reads "{{n}} min after the promise: the driver contested
the late-arrival mark; it is under review" while the mark's status is `disputed` (key `wrapup.late.riderReview`,
`trip-wrap-up.ts`), with none of the driver's text. Before, `lateLine()` ignored `mark_status` for a passenger. The
result needs no new copy: an upheld mark is `confirmed` and the plain line stays, a voided mark is not sent by the read,
so the passenger sees minutes and no mark. A passenger still cannot tell a mark confirmed by the contest window from
one upheld by staff (X6's money lines will say it). No server change; checked by the unit tests of `wrapUpView`,
not on a device.

## CHANGELOG

### Added

- B38c: a passenger's trip wrap-up says when the driver has contested the late-arrival mark and that it is under
  review (the driver's reason and note stay hidden from them).

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): the passenger wrap-up line for a contested late-arrival mark. |
