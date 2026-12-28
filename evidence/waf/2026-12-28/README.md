# Test WAF, local detection run of Mon 28 Dec 2026: storage and 5xx rows sorted (B50a)

The job logs of `waf-lane` runs 52258061022 and 52258112831 give counts per rule, method and path only, so their storage
upload and 5xx rows could not be sorted. This run sorts them on one machine.

**How:** commit `7e37a22e2`; local Supabase, Keycloak and the lane (`docker-compose.stack.yml`); `pnpm int:test`
(34 files, 278 tests passed) and `pnpm idp:test` (passed) with `SUPABASE_API_URL` on the lane. Detection mode. The
lane's image was built with one change, for this run only: `redact.awk` replaced by a pass-through, so each audit
entry kept the matched value. Those entries hold fictitious test data and local tokens; the file was deleted after the sort. A first
try had no Edge Functions running and was thrown away.

**Tally** (the same entries passed through the committed `redact.awk`): 2,744 entries, 1,574 with a rule, 1,541 over
the blocking threshold at blocking paranoia 1 (the compose default; the CI lane uses 2, which changes these totals); no `931130` on any path and no `943120`. These totals include status-only and attack traffic.

## Storage rows (31 entries)

All come from the test suites' calls (PT-AUTHZ-01, PT-PRIV-02, PT-BOPLA): objects named `.zip` in the avatars,
exports and fuel-snapshots buckets, and a visitor's refused tries.

- `911100` (method not allowed) on `PUT` and `DELETE`; `920420` (content type) on fixture uploads, reads and
  deletes, on refused tries and on the export zip uploads; the injection, XSS and protocol rules on two uploads of a
  real export zip's bytes.
- The apps reach storage through the public name only to download with a signed link. Uploads and removals are
  made by Edge Functions over the stack's own network. One signed export download went through the lane, answered
  200 and has no entry.

## 5xx rows (31 entries)

Each carries `950100` (the server answered 5xx). None has `959100` and none was interrupted. In 29 rows no rule
judges the request's values. The other two also have `920420` for a `text/plain` content type and are over the
blocking threshold on it: the push suite's start-up poll, which sets no content type, so `fetch` sends `text/plain`, while it waits for the functions to answer. All come from tests:

- internal functions and `ops-health` on a local stack that has no secret configured (`500 internal`,
  `503 not_configured`);
- three `export-my-data` 500s: PT-EF-01's calls with a forged token. This is a member-facing function; the likely
  cause is its configuration check, which runs before the token check, on a stack with no public API address;
- `eta-live` with no route server;
- one `get_public_config` 503, by its time and the code from PT-INJ-04, which ends the database sessions and polls
  until the API is back (inferred; no request id to prove it).

**Not shown:** a signed avatar photo download (no test follows that link), the staging host, USJ's own WAF, and
blocking mode for these rows.
