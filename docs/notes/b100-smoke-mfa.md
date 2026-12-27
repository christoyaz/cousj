# b100-smoke-mfa

The smoke test now reads `app.staff_mfa_required` (06 §4.5): off fails a deploy, except on production, where it warns.

## CHANGELOG

### Added

- B100: a deploy's smoke test fails when staff MFA is switched off (production: a warning).

## AI-USAGE

| Date            | Step | What was done                                                  |
| --------------- | ---- | -------------------------------------------------------------- |
| Sun 27 Dec 2026 | B100 | Cloud thread (Claude Sonnet): the smoke test's staff MFA line. |
