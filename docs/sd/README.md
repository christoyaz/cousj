# Security & Privacy Dossier (SD)

> Sources: 08 §24 (the outline: chapters 0–17 and annexes A–J); 09 §9.1, §9.2, §9.3, §9.4; `security/rls-matrix.yaml`, `docs/data-inventory.yaml`, the reports pack in `security/reports/`. Written at: B51 (core chapters), each extra's mini-gate (the extras' chapters), B106 (complete, signed off).

_CoUSJ — Security & Privacy Dossier_, in English, with a 1–2 page French « Synthèse » at the front ([synthese.fr.md](synthese.fr.md)). It answers the brief's _description des mesures de sécurité mises en œuvre_ (a description of the security measures put in place) and the addendum's security instruction (rcm rows ADD-SEC, ADD-SEC-IP, ADD-SEC-WAF, ADD-SEC-DP). Its output is a PDF plus the evidence archive (09 §9.1). Section 08 §24 owns the outline; 09 §9.2 says where it lives, which parts are generated and when each chapter is written.

Generated parts are marked ⚙. `pnpm docs:gen` builds them (09 §9.3): the brief traceability (chapter 0, `tools/docs/brief-trace.ts`), the RLS and RPC matrices (chapter 5, `tools/docs/rls.ts` and `tools/docs/rpc.ts`), the data inventory (chapter 6, `tools/docs/inventory.ts`) and the security results (chapter 16, `tools/docs/security-summary.ts`).

## Chapters

| #   | Chapter                                      | File                                                                                   |
| --- | -------------------------------------------- | -------------------------------------------------------------------------------------- |
| 0   | Summary                                      | [00-summary.md](00-summary.md)                                                         |
| 1   | Scope and architecture                       | [01-scope-and-architecture.md](01-scope-and-architecture.md)                           |
| 2   | Standards and levels                         | [02-standards-and-levels.md](02-standards-and-levels.md)                               |
| 3   | Threat model                                 | [03-threat-model.md](03-threat-model.md)                                               |
| 4   | Authentication                               | [04-authentication.md](04-authentication.md)                                           |
| 5   | Authorization                                | [05-authorization.md](05-authorization.md)                                             |
| 6   | Personal data protection                     | [06-personal-data-protection.md](06-personal-data-protection.md)                       |
| 7   | Communications, storage and secrets          | [07-communications-storage-and-secrets.md](07-communications-storage-and-secrets.md)   |
| 8   | Application security                         | [08-application-security.md](08-application-security.md)                               |
| 9   | Mobile security                              | [09-mobile-security.md](09-mobile-security.md)                                         |
| 10  | Live location and arrival (core since S0-58) | [10-live-location-and-arrival.md](10-live-location-and-arrival.md)                     |
| 11  | Money (X6)                                   | [11-money.md](11-money.md)                                                             |
| 12  | Pricing integrity (X3)                       | [12-pricing-integrity.md](12-pricing-integrity.md)                                     |
| 13  | Moderation and people safety                 | [13-moderation-and-people-safety.md](13-moderation-and-people-safety.md)               |
| 14  | Supply chain and SDLC                        | [14-supply-chain-and-sdlc.md](14-supply-chain-and-sdlc.md)                             |
| 15  | Logging, audit and incident response         | [15-logging-audit-and-incident-response.md](15-logging-audit-and-incident-response.md) |
| 16  | Security testing and evidence                | [16-security-testing-and-evidence.md](16-security-testing-and-evidence.md)             |
| 17  | Compliance checklist                         | [17-compliance-checklist.md](17-compliance-checklist.md)                               |

## Annexes

| Annex | Title                                            | File                                                                     |
| ----- | ------------------------------------------------ | ------------------------------------------------------------------------ |
| A     | Privacy notice                                   | [annex-a-privacy-notice.md](annex-a-privacy-notice.md)                   |
| B     | Charter                                          | [annex-b-charter.md](annex-b-charter.md)                                 |
| C     | Pre-filled Law 81 Art. 96 declaration (14 items) | [annex-c-law-81-declaration.md](annex-c-law-81-declaration.md)           |
| D     | Hardened configuration export                    | [annex-d-hardened-configuration.md](annex-d-hardened-configuration.md)   |
| E     | DPIA-lite                                        | [annex-e-dpia-lite.md](annex-e-dpia-lite.md)                             |
| F     | Store-compliance texts                           | [annex-f-store-compliance.md](annex-f-store-compliance.md)               |
| G     | Runbooks index                                   | [annex-g-runbooks-index.md](annex-g-runbooks-index.md)                   |
| H     | Glossary                                         | [annex-h-glossary.md](annex-h-glossary.md)                               |
| I     | WAF integration summary                          | [annex-i-waf-integration-summary.md](annex-i-waf-integration-summary.md) |
| J     | Security test plan                               | [annex-j-security-test-plan.md](annex-j-security-test-plan.md)           |
| —     | Penetration test report (self-test not run; B99) | [pentest-report.md](pentest-report.md)                                   |

## When each part is written

- The core chapters at B51 (`BUILD-STEPS.md` B51: chapters 0–6 and 8–16 for the core).
- The extras' chapters at their mini-gates (chapter 11 at X6's, B88; chapter 12 at X3's, B73).
- The rest at B106: every chapter and annex, the evidence pack from `pnpm security:all` on the current commit, every brief security line with its evidence link (08 §2), the French « Synthèse », the sign-off.
- Annex J: v1 at B50a, final at B99 (08 §24). Annex I is drawn from DG chapter 14 (09 §9.2).

## The known-issues register

[known-issues.md](known-issues.md) lists every open P2 and P3 issue and every accepted residual risk (09 §3.5). It feeds chapter 16 and TD chapter 17.

## Sign-off

TODO(docs): `Reviewed by <student> on <date> for v<version>`, filled in at B106 (09 §9.4).
