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

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                          | Recorded in full   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Thu 24 Dec 2026 | B16a | Decided by Claude: the Azure tenant URL has no `/v2.0` (Auth v2.199.0 appends it; 08 §5.1 corrected to match 01 §6.2); `SITE_URL` must be `https://www.<domain>`; `preflight.sh signin-check` lets the sign-in rules be run on a host before they land, printing rule names only. | 08 §5.1, DG ch. 03 |
