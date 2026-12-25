# pt-priv-02

PT-PRIV-02 (design 08 §20.11): after a completed account deletion, every table of every schema, Storage and the push
tokens are searched for the member's identifiers. Tables and member columns come from the catalog, so a new one fails
the test until it is filled or listed with its reason; each survivor names its design line. It runs in `pnpm int:test`
(the CI integration job); no workflow changes.

It also checks the lifecycle: at once on the request the member's other session is refused, the home point is gone and
their offered trips are cancelled; the job does nothing at day 6 and completes the deletion at day 11; then no driver
and no exact point of theirs is left on their trips, and their consents are marked withdrawn.

It passes since B43's free-text piece (#1022). Its fixture now puts cancel reasons only where the deleted member wrote
them (their own cancelled trip, a seat `cancelled_by_passenger`), as `private.clear_member_free_text` states:
"cancel_reason_text becomes null when the passenger made that cancel (status cancelled_by_passenger)".

## CHANGELOG

### Added

- B43: PT-PRIV-02, the account deletion completeness test against the local stack.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the PT-PRIV-02 completeness test. |
