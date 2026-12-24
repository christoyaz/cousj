# b50-pt-mobile-inj

B50, the rest of the attack list: PT-MOB-02, 04 and 06 read off the staging export and the generated manifest
(`tools/pentest/mob`), PT-INJ-04 (a member's text cannot start a log line, `tools/pentest/inj`, run under the hosts' database log level) and a name carrying
markup shown as text in the app and the console (PT-XSS-01). `security/pt-coverage.yaml` says what needs an APK or a
device.

## CHANGELOG

### Added

- Attack tests for the mobile build, forged log lines and markup in names.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet): mobile, log-line and name-markup attack tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                    | Recorded in full                                                      |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50 | Decided by Claude: PT-INJ-04 runs under the hosts' database log level (`log`), its control: no ERROR line is written, so member text is never echoed into the database log. | A member cannot write into a log that does not record what they sent. |
