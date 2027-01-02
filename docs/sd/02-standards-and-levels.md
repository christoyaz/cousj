# 02 · Standards and levels

> Sources: 08 §24 (chapter 2); 08 §1. Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Targets

These are the targets the design sets ([design 08 §1](../design/08-security-privacy.md)). **They are targets, not certifications.** No external assessment has been made, and the item-by-item verification is not finished (step B50 and after).

| Standard                  | Version | Target                                                                                                                       |
| ------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- |
| OWASP Top 10              | 2025    | Every category mapped to controls                                                                                            |
| OWASP API Security Top 10 | 2023    | Every item mapped                                                                                                            |
| OWASP ASVS                | 5.0.0   | L1 in full; L2 for V6, V7, V8 and V10; the listed L2 items of V2, V14 and V16; L3 items 2.3.5, 8.3.2, 14.2.6, 14.2.7, 14.2.8 |
| OWASP MASVS               | 2.1.0   | MAS-L1 plus the privacy profile MAS-P, for the mobile app                                                                    |
| OWASP Mobile Top 10       | 2024    | Cross-reference only                                                                                                         |

ASVS applies to the API and the console; MASVS to the app.

## OWASP Top 10:2025

| Category                       | Main controls on main                                                                                               | Gap                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 Broken access control      | RLS, writes through functions, access matrices and attack tests in CI, private Realtime channels                    |                                                                                                                                                         |
| A02 Security misconfiguration  | Console CSP and headers, splinter in CI, `preflight.sh`                                                             | Live check covers sign-in providers only; GraphQL not disabled                                                                                          |
| A03 Software supply chain      | Pinned Actions and images, frozen lockfile, osv-scanner, pnpm audit, zizmor                                         | No container scan; SBOM by hand only                                                                                                                    |
| A04 Cryptographic failures     | HTTPS and HSTS at the edge, encrypted session on the phone                                                          | testssl on the four staging names, once (31 Dec, [chapter 16](16-security-testing-and-evidence.md#results)); no production host                         |
| A05 Injection                  | Static SQL in functions, typed API client, React escaping, CSP, injection attack tests on the local stack (partial) | No scan that sends attacks against a deployed host; the staging scan of 31 Dec only listens ([chapter 16](16-security-testing-and-evidence.md#results)) |
| A06 Insecure design            | Threat model, seat locking, idempotency keys, per-user limits                                                       | [Chapter 3](03-threat-model.md) lists the open items                                                                                                    |
| A07 Authentication failures    | Single sign-on only, two hooks, PKCE                                                                                | [Chapter 4](04-authentication.md)                                                                                                                       |
| A08 Software or data integrity | Hash-chained, append-only audit log; no over-the-air updates                                                        | The test wallet's ledger is hash-chained ([chapter 11](11-money.md)); its signed webhooks are not built                                                 |
| A09 Logging and alerting       | Own audit log, filtered access logs, `ops-health` probe                                                             | No security-events page                                                                                                                                 |
| A10 Mishandling of exceptions  | Hooks fail closed; generic error codes; one transaction per change                                                  |                                                                                                                                                         |

The API Top 10 mapping is in [design 08 §1.3](../design/08-security-privacy.md); the controls it names are described in chapters 4, 5 and 8. The ASVS requirement identifiers are in [§1.4](../design/08-security-privacy.md). The design planned rows for V1, V5, V9 and V11; they are not written.

## Mobile level: why MAS-L1 plus MAS-P

The MAS Testing Profiles page (revised 21 September 2026, as recorded in `docs/design/BUILD-STEPS.md`) gives "L2 and P" as its example for apps with location and payments. CoUSJ targets L1 and P for these reasons:

- every access decision is made on the server, so a modified app gains nothing that a plain HTTP client would not have;
- location is used in the foreground only, and live positions are not stored;
- no real payment is built; the test wallet is partly built and switched off, with no card field and no real money;
- the extra L2 and resilience controls left out (below) cost availability or a paid service, for a small gain in this setting.

This should be re-examined before real money is added.

## Justified exclusions

| Excluded                                         | Reason                                                                                                                                                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Certificate pinning (MASVS-NETWORK-2, L2)        | A wrong or rotated pin locks every member out until a store update; behind USJ's WAF the app would see the WAF's chain                                                                    |
| Root or jailbreak detection, anti-tamper (MAS-R) | Rules are enforced on the server; detection can be bypassed and gives false alarms                                                                                                        |
| Local biometric gate (AUTH-2)                    | Not used in version 1                                                                                                                                                                     |
| ASVS V17 (WebRTC) and V4.3 (GraphQL)             | No calls. GraphQL is not used by the product; note that the design's step of disabling it is not applied ([chapter 5](05-authorization.md)), so this exclusion is not yet fully justified |

## Verification state

Recorded scans: MobSF, static (25 Dec 2026, not the release candidate), and testssl with ZAP's listening scan on staging (31 Dec 2026); see [chapter 16](16-security-testing-and-evidence.md#results). No MASTG test run is recorded. [Chapter 17](17-compliance-checklist.md) is the project's own requirement-by-requirement ASVS and MASVS self-assessment (1 Jan 2027), not a verification. The MASWE and MASTG v2 mapping is owed by step B50.

TODO(docs): the MASWE mapping, B50 and B106.
