# b18c-smoke-console

The smoke test checks the console's origin (B18c).

The host needs nothing new. `smoke.sh` runs from the release, so the check applies from the deploy that lands it, under
the installed `deploy.sh`. It runs before the release's console is installed: it judges the release's Caddy site over
the console files already live, not the new build. A first deploy has no console file yet and skips it.

If the files live now are the fault (the page does not answer 200 and the Caddy site did not change), run
`console-rollback` and deploy again. The body of the page is not judged: an empty `index.html` passes, since judging
it would let one bad file block every deploy. Checking the new build after it is installed needs a `deploy.sh` change.

## CHANGELOG

### Added

- B18c: a deploy fails when the console's page does not answer 200, sends no HSTS, or has a CSP that is missing or allows an unsafe source or framing.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B18c | Cloud thread (Claude Sonnet): the smoke test's console check and its host tests. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                         | Recorded in full    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Thu 24 Dec 2026 | B18c | Decided by Claude: the smoke test's console check is skipped while the console has no file, since it is installed after the test and Caddy's 404 then carries none of the headers being checked. | `smoke.sh`; 01 §5.4 |
