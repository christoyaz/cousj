# b16a-auth-host-rules

The auth rules of design 08 §5.3 on the staging host, before and after a deploy. Built on Tue 15 Dec and not landed
then; brought onto main.

## CHANGELOG

### Added

- B16a: a deploy is refused when the host's sign-in settings leave design 08 §5.3, and rolled back when Auth's live
  settings enable another way in.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B16a | Cloud thread (Claude Sonnet): brought the host auth rules, written by Claude Opus, onto main. |
