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

## Signed downloads in blocking mode

Same commit, lane restarted with `WAF_ENGINE_MODE=On` and blocking paranoia 2. Throwaway scripts, not committed:

- **Avatar photo:** with `features.photos` on in the local database and `COUSJ_PUBLIC_API_URL` set, a seeded persona
  uploaded a generated JPEG (`media-upload`, 200), asked for its link (`get-media-url`, 200) and downloaded it through
  the lane (200, `image/jpeg`). The download went to the lane's address, with the link's own path and token. None of the three calls added an entry with a rule.
- **Export file:** a signed link to a fixture `.zip` in `exports` downloaded through the lane (200), with no match.
  The fixture was made and removed directly on the stack, not through the lane.

## The suites again in blocking mode

`pnpm int:test` and `pnpm idp:test` with `WAF_ENGINE_MODE=On`, blocking paranoia 2, the stack reset and without the two
settings above; the committed `redact.awk`. 2,724 entries, 1,534 blocked.

- `idp:test`: 85 of 85 passed.
- `int:test`: 242 passed, 34 failed, 2 skipped. The 9 files with failures are all under `tools/pentest` (authz, BOPLA,
  errors, injection, price, deletion); the other 25 files passed. Most of those failures come from attack strings, broken bodies or direct table writes, where a test expects the API's own answer. Not every failure was read.
- The 2 skipped are PT-AUTHZ-01's two Storage tests, skipped after the lane refused their fixture upload: the
  visitor's storage checks did not run in blocking mode.
- Two of the failures read (PT-PRIV-02, PT-BOPLA's export) are the test process's own storage calls through the lane,
  refused with 403: a zip upload or a `DELETE`. Deployed, the Edge Functions make these inside the stack's network.
- **Storage rows:** 11, all blocked: 8 `DELETE`s on `911100` (3 also on `920420`) and 3 uploads on `920420` (2 also on the injection,
  XSS and protocol rules). Fewer than in detection mode, because
  refused fixtures stop later steps, so this is a partial repeat.
- **5xx rows:** 29, each with `950100` alone, none blocked and no `959100`: a server error reaches the client as it
  is. The push suite's poll was blocked on
  `920420` (one entry), so it gave no 5xx row; the poll waits for a 403, so the WAF's refusal ended the wait early.

**Not shown:** the staging host, USJ's own WAF, and the apps themselves behind a WAF.
