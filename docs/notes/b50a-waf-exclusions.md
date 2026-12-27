# b50a-waf-exclusions

Two calls the lane now makes matched a CRS rule: a fuel price entry with its source link (931130) and the driver app's `eta-live` (943120, blocked with 403 already at blocking paranoia 1). Each has a scoped exclusion (08 §16.6). This follows the two proposals of `evidence/security/b50a-waf-triage-2026-12-26.md`.

## CHANGELOG

### Fixed

- B50a: the test WAF no longer refuses the driver's arrival times call or flags a fuel price's source link.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Sun 27 Dec 2026 | B50a | Cloud thread (Claude Sonnet): two WAF exclusions and the tests. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B50a | Decided by Claude (technical): exclude 931130 for `p_source_url` on the fuel price call and 943120 for the name `session_id` on `eta-live`, both seen in the lane. |
