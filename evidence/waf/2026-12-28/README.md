# Test WAF, local detection run of Mon 28 Dec 2026: storage and 5xx rows sorted (B50a)

The job logs of `waf-lane` runs 52258061022 and 52258112831 give counts per rule and path only, so their storage
upload and 5xx rows could not be sorted. This run sorts them on one machine.

**How:** commit `7e37a22e2`; local Supabase, Keycloak and the lane (`docker-compose.stack.yml`); `pnpm int:test`
(34 files, 278 tests passed) and `pnpm idp:test` (passed) with `SUPABASE_API_URL` on the lane. Detection mode. The
lane's image was built with one change, for this run only: `redact.awk` replaced by a pass-through, so each audit
entry kept the matched value. Those entries hold fictitious test data and local tokens; they were not kept. A first
try had no Edge Functions running and was thrown away.

**Tally** (the same entries passed through the committed `redact.awk`): 2,744 entries, 1,574 with a rule, 1,541 over
the blocking threshold; no `931130` on any path and no `943120`. These totals include status-only and attack traffic.

## Storage rows (31 entries)

All come from the test suites' calls (PT-AUTHZ-01, PT-PRIV-02, PT-BOPLA): objects named `.zip` in the avatars,
exports and fuel-snapshots buckets, and a visitor's refused tries.

- `911100` (method not allowed) on `PUT` and `DELETE`; `920420` (content type) on fixture uploads and reads; the
  injection, XSS and protocol rules on two uploads of a real export zip's bytes.
- The apps reach storage through the public name only to download with a signed link. Uploads and removals are
  made by Edge Functions over the stack's own network. One signed export download went through the lane, answered
  200 and has no entry.

## 5xx rows (31 entries)

Each carries `950100` (the server answered 5xx), two also `920420` for a `text/plain` test body. None has
`959100` and none was interrupted. No rule here judges the request's values. They come from tests that provoke the
answer: internal functions called without their secret (`500 internal`), push retries, `eta-live` with no route
server, and `ops-health`. One `get_public_config` answered 503; its cause was not traced.

**Not shown:** a signed avatar photo download (no test follows that link), the staging host, USJ's own WAF, and
blocking mode for these rows.
