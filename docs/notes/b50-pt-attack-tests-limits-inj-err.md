# b50-pt-attack-tests-limits-inj-err

B50 piece 3, second half, part 1 (design 08 §25.4): attack tests that run against the local stack through PostgREST, with
the persona sign-in of the other integration tests. They add what the database tests cannot show, the HTTP answer a
client gets. PT-RATE-01/02 (the 61st search is 429 with retry_after_s; a pin grid meets the same cap), PT-INJ-01..03
(an injection string in every text parameter of every member-callable function, PostgREST filter syntax in table reads:
no 5xx, no SQL in the body, no public table changed by a content hash; the run reaches 24 of 84 text parameters, so INJ-01/02 are partial), PT-ERR-01 (malformed payloads give a 4xx without SQL, stack or internal
name). `security/pt-coverage.yaml` is the register: each PT id with its test, or why it cannot run locally. Two gaps it
records: the search monitoring flag (`limits.search_flag_per_day`) and the request id of "generic errors with a request
id" are built nowhere.

## CHANGELOG

### Added

- B50: attack tests for the request limits, injection and malformed requests against the local stack, and a register
  of the penetration-test catalogue.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): PT-RATE, PT-INJ and PT-ERR attack tests, the register. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): PT-RATE-04 (Auth's per-IP limits) is not run on the local stack because it would lock the suite's own sign-ins for five minutes; it waits for the staging self-pentest. The register lists such rows. | 08 §25.4         |
