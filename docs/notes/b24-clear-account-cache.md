# b24-clear-account-cache

The cached account state (05 §7.6) is removed whenever a boot finds no session.

## CHANGELOG

### Fixed

- The phone forgets the last member's account state once no one is signed in.

## AI-USAGE

| Date            | Step | What was done                                                      |
| --------------- | ---- | ------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B24  | Cloud thread (Claude Sonnet): account state cache cleared, tested. |
