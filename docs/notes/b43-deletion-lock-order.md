# b43-deletion-lock-order

B43 part 1c (design 03 §1.8 level 4): `private.deletion_effects` took the member's user lock first and each passenger's lock later,
inside `private.deletion_cancel_trip`. A driver's `interrupt_trip` locks its passengers in ascending order, so the two deadlock when
a passenger of the member's trip has a lower id than the member and also rides a trip in progress with the member (found and
reproduced with two sessions by the ban-sessions review). The member's lock and every such passenger's lock are now taken in one
ascending pass before the first cancellation. Test 81 logs the order of the `user` lock keys.

## CHANGELOG

### Fixed

- B43: a scheduled account deletion takes its user locks in ascending id order, so it cannot deadlock with a driver interrupting a trip.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): fix the lock order of the deletion's cancellations (part 1c). |
