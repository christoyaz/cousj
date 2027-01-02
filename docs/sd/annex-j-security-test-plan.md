# Annex J · Security test plan

> Sources: 08 §24 (annexes); 08 §7, §16.6, §18, §25 (with PT-EDGE-01 and PT-WS-01). Written at: B50a (v1), B99 (final), B106 (in the dossier, with Annex I).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The plan for STI's testers and for the project's own self-test. The case catalogue is [08 §25.4](../design/08-security-privacy.md) and §16.6 (WAF); it is not copied here. **The plan has not been executed** (B99).

## Scope

- In: the project's local stack; its own staging host; the app builds (Android APK, iOS simulator build).
- Out, never tested: USJ systems (tenant, websites, mail); Microsoft, Google, Apple and Expo services; public map servers; any traffic, fuel-price or payment provider.
- Cases for features not on `main` or switched off (wallet, pricing, photo storage, ratings) are not applicable until built and switched on.

## Rules of engagement

- Written permission is required before anyone other than the maintainer tests the staging host ([`SECURITY.md`](../../SECURITY.md)).
- Only fictitious personas; no social engineering; no destructive or denial-of-service testing outside an agreed load test on staging.
- Stop, record and report if real personal data appears. Evidence is sanitised of tokens, keys and cookies and kept in `evidence/pentest/<date>/`.
- Findings are reported privately, never as public issues.

## Methods

Persona-by-persona authorisation requests over HTTP; scanners (Semgrep, gitleaks, osv-scanner, zizmor, Splinter; ZAP, testssl (`web-scan.yml`, run once against staging on 31 Dec 2026), MobSF (one run); Trivy once added); traffic inspection of the app on an emulator; MASTG tests for MAS-L1 and MAS-P.

## Environments

| Environment        | Use                                                 | State                                                                                                                                                       |
| ------------------ | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local stack and CI | authorisation, database, function and console tests | available                                                                                                                                                   |
| Staging host       | dynamic scans, TLS, load                            | deployed; testssl and ZAP's listening scan run once (31 Dec 2026, [chapter 16](16-security-testing-and-evidence.md#results)); one rate-limit check (26 Dec) |
| Local test WAF     | WAF cases, and the API suites through it            | built (`infra/waf/`)                                                                                                                                        |
| `waf-*` hostnames  | WAF cases on the staging host                       | **not built** (B50a)                                                                                                                                        |

## Roles

| Role                         | Who                                       |
| ---------------------------- | ----------------------------------------- |
| Test lead, fixes             | the student                               |
| Test execution               | the project; STI's testers if USJ chooses |
| Severity and risk acceptance | the student; USJ after hand-over          |

## Schedule

After the feature freeze (B99), with scans and the attack script (B50) before it. No date is fixed.

TODO(docs): dates and tester names' roles (B99).

## Entry criteria

Features frozen; deployed build identified by commit; `ci-ok` green; personas seeded; permission recorded.

## Exit and pass criteria

- Every applicable case run, with its result and evidence.
- No open Critical or High finding without a dated, accepted exception (times in chapter [14](14-supply-chain-and-sdlc.md)); severity by CVSS v4.0.
- Each fix has a regression test and a retest of the original case.
- The WAF lane green in blocking mode, or the WAF claim is not made.

## Cases already covered by automated tests

Partial coverage only, not a substitute for running the catalogue.

| Cases                                     | Covered by                                                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| PT-AUTHZ                                  | the RLS and RPC matrix tests                                                                                                          |
| PT-AUTH, SESS, BOLA, BOPLA, BFLA, RT, VIS | per case, with what stays partial or not built: `security/pt-coverage.yaml`                                                           |
| PT-WAF-02, 03, 06; PT-LOG-01 (part)       | `tools/waf/lane.int.test.ts`, weekly `waf-lane` workflow and developer machines; PT-LOG-01 also in part by `tools/pentest/log/` in CI |
| PT-LIVE (05 and 06 partial)               | database and Realtime tests, `native-guard`, the location lint rule (`packages/config/eslint.js`)                                     |
| PT-RATE, INJ, XSS, ERR, ARR, PRIV, DL     | in part, per case: `security/pt-coverage.yaml`                                                                                        |
| PT-CONF                                   | database configuration check, Splinter                                                                                                |
| PT-SC (part)                              | dependency audit and secret scan in CI; SBOM by hand (chapter 14)                                                                     |
| PT-EDGE-01 (configuration only)           | `tools/checks/caddyfile.test.ts`; not run against a server                                                                            |

Not covered: the rest of PT-LOG-01, the device cases of PT-MOB, PT-NET, the other PT-WAF cases, the cases the register marks partial, not local or not built, PT-DL on a device.

## WAF run of Wed 23 Dec 2026

On a developer machine, the integration suite (91 tests) and the sign-in suite (81 tests) passed with the test WAF in front of the local stack in detection mode at blocking paranoia 2. The only rules that matched were on one test's `text/plain` call (Annex I, I.3). The files that sign in or call the API through `SUPABASE_API_URL` (the Realtime, push and Keycloak GoTrue suites) went through it; the seed and race files and `claims.int.test.ts` do not call it that way. Realtime frames went through it; Coraza does not inspect them. Repeat: the commands at the top of `infra/waf/docker-compose.stack.yml`, which include running each suite with `SUPABASE_API_URL`.

The same two suites then passed in **blocking** mode (Thu 24 Dec 2026), at blocking paranoia 1 and again at 2. One call was blocked each time: the `text/plain` test call to `notify-dispatch`, whose test expects a 403 and so did not tell the firewall's refusal from the function's.

## WAF runs to 28 Dec 2026

| Date (2026)   | Where                                                                                                                                                                                                             | Mode, blocking paranoia | Result                                                                                                                                      | Record                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 23 Dec        | developer machine, in front of the local stack                                                                                                                                                                    | detection, 2            | integration (91) and sign-in (81) tests passed; the only matches were one test's `text/plain` call                                          | the section above                                                                |
| 24 Dec        | same                                                                                                                                                                                                              | blocking, 1 and 2       | both suites passed; one call blocked each time (that test call)                                                                             | same                                                                             |
| 24 Dec        | `pnpm waf:test`, stand-in API                                                                                                                                                                                     | detection and blocking  | 26 of 26 lane tests passed                                                                                                                  | [evidence/waf/2026-12-24](../../evidence/waf/2026-12-24/README.md)               |
| 24 and 26 Dec | `waf-lane` run [51687195692](https://github.com/christoyaz/cousj/actions/runs/51687195692) (pull request) and scheduled run [51986943698](https://github.com/christoyaz/cousj/actions/runs/51986943698) on `main` | detection, 2            | first passed; second **failed**: 3 integration tests, because the edge replaced an `Accept` header in one test case (test fixed in PR 1247) | [triage](../../evidence/security/b50a-waf-triage-2026-12-26.md)                  |
| 27 Dec        | `waf-lane` runs [52091498873](https://github.com/christoyaz/cousj/actions/runs/52091498873) and [52091512412](https://github.com/christoyaz/cousj/actions/runs/52091512412)                                       | detection               | passed, not clean: rule 931130 matched the source link of a price call and a rate call, excluded since                                      | [comment](https://github.com/christoyaz/cousj/pull/1279#issuecomment-8121560895) |
| 28 Dec        | `waf-lane` runs [52258061022](https://github.com/christoyaz/cousj/actions/runs/52258061022) and [52258112831](https://github.com/christoyaz/cousj/actions/runs/52258112831)                                       | detection               | passed; no 931130 on a price or rate call and no 943120                                                                                     | [comment](https://github.com/christoyaz/cousj/pull/1279#issuecomment-8145607327) |
| 28 Dec        | developer machine, local stack                                                                                                                                                                                    | detection, 1            | integration (278) and sign-in tests passed                                                                                                  | [evidence/waf/2026-12-28](../../evidence/waf/2026-12-28/README.md)               |
| 28 Dec        | same, the suites again                                                                                                                                                                                            | **blocking**, 2         | sign-in 85 of 85 passed; integration **242 passed, 34 failed, 2 skipped**                                                                   | same                                                                             |

The 34 failures of 28 Dec are all in attack test files (`tools/pentest/`: authorisation, object properties, errors, injection, price, deletion); the other 25 files passed. Most come from attack strings, broken bodies or direct table writes, where a test expects the API's own answer and gets the WAF's refusal. **Not every failure was read**, and the 2 skipped Storage checks did not run in blocking mode. All of this was local or on a CI runner: nothing ran on staging or in front of USJ's WAF.
