# b50a-waf-triage

The firewall lane's findings, sorted (B50a): `evidence/security/b50a-waf-triage-2026-12-26.md`.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B50a | Cloud session (Claude Sonnet): sorted the weekly firewall lane's matches, two exclusions proposed. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                      | Recorded in full                                  |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Sat 26 Dec 2026 | B50a | Decided by Claude: no exclusion changes with the triage. Proposed for a separate critical change, each after a corpus case: 931130 on `p_source_url` of `admin_enter_fuel_price`, and 943120 on `session_id` of `eta-live`. None for the injection, protocol or method rules. | `evidence/security/b50a-waf-triage-2026-12-26.md` |
