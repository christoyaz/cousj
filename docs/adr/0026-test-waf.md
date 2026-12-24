# ADR 0026: the test WAF is our own Caddy with Coraza and the OWASP CRS, local first (B50a)

- **Status:** accepted, Wed 23 Dec 2026 (Claude, technical; the engine and rule set are design 01 §3 and §7.4)
- **Step:** B50a part 1, `infra/waf/`, `pnpm waf:test`. **Design:** 01 §7.4; 08 §16.6, §19.1, §25.4

## Decision

1. **Engine:** a second build of our Caddy with `coraza-caddy` v2.6.2, on the two base images `images.lock` already
   pins. The module is pinned by version (checked against the Go checksum database).
2. **Rules:** OWASP CRS 4.25.3 LTS, added by checksum. It is a security release (22 Dec 2026), so it is taken at
   once, without the seven-day wait.
3. **Local only in this part.** `infra/waf/docker-compose.waf.yml` is its own Compose project behind the `waf`
   profile; the deployed stack does not include it and no host script names it. The design's `waf-*` staging
   hostnames, the weekly job and the runs of the app and console suites through the WAF are later parts.
4. **Modes:** `DetectionOnly` by default, blocking paranoia 1 and detection paranoia 2; `On` blocks.
5. **Logs:** matched requests only. Coraza's entry quotes the value a rule matched (a message, a position, a name,
   a token), so it is never written: `redact.awk` makes a new line from the transaction ID, time, method, the
   path cut to the API's shape, whether it was blocked, the rule IDs and, for a fixed list of arguments, their
   names (08 §16.6, §19.1). The entry holds no header, body, query string or client address. Tuning a false alarm therefore means repeating the request on
   the lane with fictitious data.
6. **Exclusions:** `infra/waf/cousj-exclusions.conf`, each by host, path, argument and rule ID.

## Licence and cost

| Dependency                                         | Version | Used for                   | Licence    | Cost |
| -------------------------------------------------- | ------- | -------------------------- | ---------- | ---- |
| `coraza-caddy` (with OWASP Coraza), test tool only | 2.6.2   | the WAF engine in Caddy    | Apache-2.0 | $0   |
| OWASP Core Rule Set, test tool only                | 4.25.3  | the rules the engine loads | Apache-2.0 | $0   |

## What is not proven

The lane and the API suites ran on a cloud VM, not on staging. Only the integration and sign-in test files that
read `SUPABASE_API_URL` went through the WAF. The audit row's client address (PT-WAF-03, the part GoTrue writes),
PT-WAF-05 (idle and live-location WebSocket cases) and the app and console screens through the WAF are still to be
shown. A request's path is kept in the API's shape (`/rest/v1/<name>`), so a name a caller invents there is
logged. Caddy's own lines have query strings and IPv4 addresses removed, not IPv6. A line that is neither a whole audit entry nor one of Caddy's JSON lines, a start-up error included, is logged only as unreadable. USJ's own WAF has not seen
CoUSJ.
