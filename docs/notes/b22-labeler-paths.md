# b22-labeler-paths

Two more paths take the security-critical label (B22, the labeler leftover of the B01b retro reviews).

## CHANGELOG

### Changed

- B22: a change to `tools/docs/erd.ts` (its `--check` is a db job gate, like `tools/db/types.ts`) or to
  `docs/data-inventory.yaml` (an entry moved from P to R drops its retention-job need) now carries the
  `security-critical` label, so it gets the two review rounds and the security review. Only stricter.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B22  | Cloud thread (Claude Sonnet): two labeler paths and their gate-wiring test cases, test first (red). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Ref                     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Wed 23 Dec 2026 | B22 | Decided by the coordinator on the student's standing instruction to take the recommended option on technical questions (the student can reverse it; BUILD-STEPS B22 left the question to the student, but the change only adds paths, which CLAUDE.md lets Claude decide, and the student's standing instruction covers it): `tools/docs/erd.ts` and `docs/data-inventory.yaml` join the labeler's security-critical paths. The carried question of the B01b retro. | BUILD-STEPS B22 carried |
