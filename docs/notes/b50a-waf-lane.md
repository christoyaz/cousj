# b50a-waf-lane

The test WAF, local (B50a part 1).

## CHANGELOG

### Added

- B50a: a local test WAF (Coraza with the OWASP rule set) in front of the edge, run with `pnpm waf:test`.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50a | Claude built the local WAF lane, its scoped exclusions and log redaction (no matched value is kept), tests first, ran the API suites through it and drafted the dossier annexes I and J parts. |

## decisions-log

| Date            | Decision                                                                                                                                   | Why                                                                                           | By     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------ |
| Wed 23 Dec 2026 | B50a part 1 runs the test WAF as its own Compose project, local only; the `waf-*` staging hostnames come later (ADR 0026).                 | Nothing staging runs may change in this part.                                                 | Claude |
| Wed 23 Dec 2026 | The test WAF removes query strings from every log line, and 4.25.3 of the rule set is taken without the seven-day wait (security release). | A matched request is logged with its whole address, which can hold a sign-in code (08 §19.1). | Claude |
