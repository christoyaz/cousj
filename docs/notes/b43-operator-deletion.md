# b43-operator-deletion

B43. A member who cannot sign in can now have their deletion recorded by an operator on the server.

## CHANGELOG

### Added

- B43: an operator can record an account deletion on the server for a member who cannot sign in.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the operator-only call, its tests, runbook and design. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                                                                                                                | Why                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B43  | The PC manager, under the student's delegation: a deletion for a member who cannot sign in is recorded by a host-only function in the private schema, never by the console; staff and unknown ids are refused; it reports and rolls back unless confirmed; identity is proven by the USJ sign-in first. | The request ends trips at once and has no undo; a console button would let any admin delete anyone. |
