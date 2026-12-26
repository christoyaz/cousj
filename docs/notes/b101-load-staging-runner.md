# b101-load-staging-runner

B101, part 2f-1: the runner side of the staging signed-in reads (Christo, 23 and 25 Dec 2026). The staging read profile of the k6 script and the stepped run follow in their own parts; nothing runs on staging.

## CHANGELOG

### Added

- Load test runner: the signed-in reads on our staging host (staging profile only, `--minutes` 1 to 5), the token file deleted when the run is over, and a stop with a plain message when the identity provider does not accept the public demo password.

## AI-USAGE

| Date       | Step | What was done                                                                                                                                                                              |
| ---------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-25 | B101 | Runner part for the staging signed-in reads (Christo's limits of 23 and 25 Dec): tests first, then the staging plan, `--minutes`, token cleanup and the refused-login stop; Opus critique. |
