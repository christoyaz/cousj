# b50-web-scan

A weekly security scan of the console, the API and the staging host's TLS.

## CHANGELOG

### Added

- B50: the weekly `web-scan` workflow: ZAP on a local stack in the runner, and testssl with ZAP's listening scan on
  staging. Both are off the schedule until switched on; the staging job is off altogether until then.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): `web-scan.ts`, `web-scan.yml`, ADR 0028, two pins. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): the scan is its own workflow; the API attack scan runs against the local stack only; public logs get counts and grades only; it turns red on a High alert, a TLS grade under A, or a scan that did not run. | 09 §5.4          |
