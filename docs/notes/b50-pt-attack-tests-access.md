# b50-pt-attack-tests-access

B50 piece 3, first half: the attack list's AUTH, SESS, BOLA, BOPLA, BFLA, RT and VIS cases, against the local stack
only. New tests where nothing proved a case (sessions, identifiers in member responses, past trips, channels open
across a block or a cancelled seat); `security/pt-coverage.yaml` names the proof of each id, and
`tools/checks/pt-coverage.test.ts` fails when a named file is missing. `pnpm security:all` runs the proofs outside
`tools/pentest` as well, in its `pentest` and `pentest-sign-in` steps, and refuses a named live test (`*.int.test.ts`) that no step runs. Unit tests the
register cites are not run by that command, and its report says so.

## CHANGELOG

### Added

- Attack tests for sign-in sessions, access to other members' data and open Realtime channels.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): the first half of the attack list as tests. |
