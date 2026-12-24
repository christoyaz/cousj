# pt-priv-02

PT-PRIV-02 (design 08 §20.11): after a completed account deletion, every table of every schema, Storage and the push
tokens are searched for the member's identifiers. Tables and member columns come from the catalog, so a new one fails
the test until it is filled or listed with its reason; each survivor names its design line. It runs in `pnpm int:test`
(the CI integration job); no workflow changes.

The test fails on a real leftover, kept red: `trips.notes`, `trips.cancel_reason_text` and
`bookings.cancel_reason_text` keep the deleted member's own free text. Design 08 §20.11 keeps pseudonymised rows and
labels, and no line keeps these.

## CHANGELOG

### Added

- B43: PT-PRIV-02, the account deletion completeness test against the local stack.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the PT-PRIV-02 completeness test. |
