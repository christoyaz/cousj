# b101-load-staging-script

B101, part 2f-2: the staging read profile of the signed-in k6 script (Christo, 23 and 25 Dec 2026). It runs only through the runner of part 2f-1 and only when he confirms the quiet moment; nothing runs on staging from this part. The runbook, the evidence and the stepped run follow in their own parts.

## CHANGELOG

### Added

- B101: `load/k6/signed-in.js` has a staging profile: 20 different fictitious members (never staff), 20 virtual users for 1 to 5 minutes, one read every 4 seconds each (search, My trips, trip detail), on our staging API only, aborted by k6 above 1 % failed requests or checks.

## AI-USAGE

| Date       | Step | What was done                                                                                                                           |
| ---------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | B101 | Staging read profile of the signed-in k6 script, ported from the old combined branch with its review fixes, tests first; Opus critique. |
