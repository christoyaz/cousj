# B50a: the firewall lane's findings, sorted (Sat 26 Dec 2026)

Counts only. Test WAF of `infra/waf/` (OWASP CRS 4.25.3, detection mode, blocking paranoia 2), local stack,
fictitious personas. No WAF of STI's is involved.

## Source

| Run           | Event, branch, commit          | Result                        | Requests | Matched a rule | Over the threshold (949110) | Logged for status only |
| ------------- | ------------------------------ | ----------------------------- | -------- | -------------- | --------------------------- | ---------------------- |
| `51687195692` | pull request, B50a, `95d818ec` | success                       | 2453     | 991            | 961                         | 738                    |
| `51986943698` | schedule, `main`, `c4e7e3c6`   | failure (3 integration tests) | 3830     | 1342           | 1314                        | 926                    |

The table below sorts the first run, the latest successful one. The artefacts could not be downloaded from this
session (the proxy refuses the artefact host), so the figures come from the report that each job prints in its log
(REST), which is the text of `summary.txt`.

## What the figures can and cannot say

- The report counts **rule matches per rule and path**, not requests. A request matches several rules, and the report
  does not say which of the 961 requests over the threshold reached which path. No per-class request count is given.
- The counts include the matches of the requests that stayed under the threshold.
- Classes come from reading the test that sends the path (`tools/pentest/`), not from the events themselves, which
  were not available. A legitimate call hidden inside a row that attack tests also reach would not show.

## Sorting (run `51687195692`: 1557 rows, 142 method and path pairs, 5846 rule matches)

| Class                         | Paths                                                                                | Rules                                                                             | Matches | Basis                                                                                                                                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Attack test, correctly scored | the RPCs, 3 Edge Functions, table reads and writes, storage (all but the rows below) | SQL injection (942xxx), protocol (920xxx, 921xxx), 930120, 932xxx, 911100, 200002 | 5789    | PT-INJ-01 to 04, PT-ERR and the authorisation tests send hostile strings, broken bodies and table writes that must be refused                                                                                                                                           |
| Unclear                       | `get_public_config`, 5 Edge Function paths                                           | 950100 (a 5xx answer; a response rule, not part of the inbound threshold)         | 29      | The tests restart the API or call jobs that answer 5xx; the log does not say which                                                                                                                                                                                      |
| Unclear                       | `POST /functions/v1/eta-live`                                                        | 943120 (`session_id` with no Referer)                                             | 5       | The app sends exactly this name, so a real driver call is expected to match; the rows cannot be told from the attack calls                                                                                                                                              |
| Unclear                       | `POST /storage/v1/object`                                                            | 920240, 920270, 920271, 920420, 921150, 932xxx, 941340, 942xxx                    | 21      | The authorisation tests upload the text `fixture`; the export test (`pt-bopla`) uploads a real zip, most likely the source of most of these (inferred, no events). That one is a legitimate upload; the app has no upload of its own yet, so a photo upload is untested |
| Unclear                       | `POST /functions/v1/notify-dispatch`                                                 | 920420                                                                            | 2       | An internal job's path, called by tests                                                                                                                                                                                                                                 |
| Legitimate, wrongly scored    | none shown in this run (the export zip may be one, see storage)                      | none                                                                              | 0       |                                                                                                                                                                                                                                                                         |

Two points on the attack class:

- **920420 (content type)** on `trip-quote` (162), `search-trips` (36) and `eta-live` (9): 207 matches, which is the
  23 string keys of PT-INJ-01 times its 9 strings. That test sends no `Content-Type` of its own (Node then sends `text/plain`); the app's `functions.invoke`
  sends an object body as JSON. A test artefact: no exclusion.
- **911100 (method)** on `PATCH` and `DELETE` of tables and on storage: the authorisation tests. The app writes no
  table directly. Keep the rule.

## Found in the later run on `main`

| Class                            | Path                                       | Rule                           | Matches | Basis                                                                                                                                                  |
| -------------------------------- | ------------------------------------------ | ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Legitimate value, wrongly scored | `POST /rest/v1/rpc/admin_enter_fuel_price` | 931130 (URL to another domain) | 18      | `pt-inj-staff` keeps a valid `p_source_url` while it attacks `p_decision_no` and `p_reason` (2 x 9 = 18). A real fuel price carries such a source link |
| Unclear                          | `POST /functions/v1/eta-live`              | 943120                         | 6       | As above                                                                                                                                               |

The rest of that run's rows were not sorted one by one. It also failed 3 integration tests. Cause, found on 27 Dec:
the edge replaces the `Accept` header on `send_message`, so a test's GeoJSON case reached the function and filed an
extra report (`realtime/user-topic`, one case; `seed/seed`, two). The test is fixed in PR 1247.

## Proposed exclusions (none applied; a separate critical change to `infra/waf/`)

| Proposal                                                                                                            | First                                                                        |
| ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Remove 931130 for `ARGS:json.p_source_url` on `/rest/v1/rpc/admin_enter_fuel_price`                                 | A case in `tools/waf/corpus.ts` with a source link, red before the exclusion |
| Remove 943120 for `ARGS_NAMES:json.session_id` on `/functions/v1/eta-live`, only if the corpus case shows the match | The app's own `eta-live` body as a corpus case                               |

No exclusion is proposed for the injection, protocol or method rules.

## Left for B50a's "done when"

Two detection runs with every would-block event fixed or excluded are not reached: the two changes above, a corpus
case for `eta-live`, `search-trips` and the photo upload, and a report that lists events or request counts per path
(so that a mixed row can be split).
