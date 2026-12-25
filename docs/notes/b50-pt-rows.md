# b50-pt-rows

B50: `pnpm security:all` could not run the attack tests, because two helper unit tests sat under `tools/pentest`.
They move to `tools/checks` and a test keeps the folder to live tests. PT-LOG-01 has its live log search, and the
request id of an Edge Function refusal is now asserted.

## CHANGELOG

### Added

- An attack test that searches the local service logs after a live trip for data about members (the local sign-in
  server logs names and e-mails at its local level; the staging level is checked apart).

### Fixed

- The local security run runs the attack tests again.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B50  | Cloud thread (Claude Sonnet): the log search, the error rows and the security run. |
