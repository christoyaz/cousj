# 16 · Security testing and evidence

> Sources: 08 §24 (chapter 16); 08 §25; `security/reports/<latest>/` (⚙ by `tools/docs/security-summary.ts`, 09 §9.3); [known-issues.md](known-issues.md). Written at: B51 (core), B99 (the pentest report), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

Design: [08 §7 and §25](../design/08-security-privacy.md). The plan for the tests is [Annex J](annex-j-security-test-plan.md); open issues are in [known-issues.md](known-issues.md).

## Test strategy

| Layer                                                          | What it proves                                                            | Where                                                                                                                       | State                                                                                                                                      |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Access matrix                                                  | each persona may or may not read a table or call a function               | `security/rls-matrix.yaml`, `security/rpc-matrix.yaml`, generated pgTAP in `supabase/tests/`, `security/matrix-coverage.ts` | Built, in CI                                                                                                                               |
| Database tests                                                 | state machines, refusals, limits, audit, hooks                            | `supabase/tests/database/`, `supabase/tests/hooks/`                                                                         | Built, in CI                                                                                                                               |
| Attack cases (sign-in, sessions, access, Realtime, visibility) | a member or outsider is refused what is not theirs                        | `security/pt-coverage.yaml`, `tools/pentest/`, `supabase/tests/security/`, `tools/checks/pt-coverage.test.ts`               | Built for the AUTH, SESS, BOLA, BOPLA, BFLA, RT and VIS families, local stack and CI; some rows partial or not built, as the register says |
| WAF lane                                                       | the listed normal requests pass a test WAF, sample injections are blocked | `infra/waf/`, `tools/waf/lane.int.test.ts`                                                                                  | Local, stand-in API, run by hand                                                                                                           |
| Canary                                                         | a deliberately wrong policy must make the run fail                        | `tools/security/canary.ts`                                                                                                  | Built, in CI                                                                                                                               |
| Edge Functions                                                 | authentication of callers, input handling, outbound client                | `supabase/functions/**/*.test.ts`, `packages/net`                                                                           | Built, in CI                                                                                                                               |
| Integration                                                    | Realtime topic membership, concurrency races                              | `tools/realtime/`, `tools/races/`                                                                                           | Built, in CI                                                                                                                               |
| Client                                                         | component and unit tests; console end-to-end with Playwright and axe      | `apps/*`, `tools/e2e-console.ts`                                                                                            | Built, in CI                                                                                                                               |
| Build guards                                                   | cleartext, permissions, no background location                            | `tools/checks/`                                                                                                             | Built, in CI                                                                                                                               |
| Scanners                                                       | SAST, secrets, dependencies, workflows, database advisors                 | chapter [14](14-supply-chain-and-sdlc.md)                                                                                   | Built, in CI                                                                                                                               |
| Dynamic and device scans                                       | ZAP, testssl, MobSF, Trivy                                                |                                                                                                                             | **Not built** (B50)                                                                                                                        |
| `pnpm security:all` and the report pack                        | one command, dated results                                                | `tools/security/all.ts`; `security/reports/` holds only its README, no committed run                                        | Partial: the command is built (B50 part 1); Trivy and a committed report pack are not                                                      |
| Attack script (`security/demo-attacks.sh`)                     | refused attempts shown live                                               |                                                                                                                             | **Not built** (B50)                                                                                                                        |

The testing is done by the project itself. No independent or human penetration test has been made.

## Results

No results pack exists, so no pass counts are reported here. The evidence today is the CI run on each merged commit, visible in the repository's Actions history. Manual device and host records are under `evidence/`.

TODO(docs): the generated results section (`security-summary`, 09 §9.3) once the `security-summary` script exists and `security:all` has a committed run (B50, B106).

## Penetration test

**Not done.** The self-test of 08 §25 (B99) is planned after the feature freeze. Some of its cases are already covered by automated tests (Annex J lists which), which is not the same as the test.

TODO(docs): the pentest report (B99).

## Known-issues register

[known-issues.md](known-issues.md) holds open lower-severity issues and accepted risks. It holds its first rows (KI-01 to KI-05: open low findings and one accepted risk) and must not be read as the full list of open issues. The limits stated in chapters 13 to 15 and 17 should be entered there before sign-off.
