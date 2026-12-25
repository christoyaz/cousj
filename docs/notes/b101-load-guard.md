# b101-load-guard

B101, part 1a: the load test's target guard, the k6 script's own refusal and ADR 0032 (design 09 §4.13, 08 §25.2). The runner that starts k6 in its container follows in the next part (its own note); no run against staging.

## CHANGELOG

### Added

- B101: the load test's target guard (`tools/load/target-guard.ts`) refuses every target but the local stack and our own staging host, and the k6 morning-peak script carries the same pattern and refuses by itself (it also follows no redirect and fails the run unless its requests answer 200). The runner and the signed-in steps follow in the next parts.

## AI-USAGE

| Date            | Step | What was done                                                                                                           |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the load test's target guard, k6 smoke script and ADR 0032, landed in a first small part. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                              | Recorded in full              |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Wed 23 Dec 2026 | B101 | Decided by Claude: k6 2.4.0 in its container pinned by digest (ADR 0032); every load target but the local stack and our own staging host is refused, by the guard and again by the script; the image digest is kept out of `images.lock`, so a deploy never pulls it. | docs/adr/0032-k6-load-test.md |
