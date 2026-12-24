# b16a-auth-config-compose

The auth rules of design 08 §5.3 on the compose auth service, which staging and production run, and on the auth
values `staging.plain.env` commits. Follows
`b16a-auth-config-check` (the same rules on `supabase/config.toml`).

## CHANGELOG

### Added

- B16a: CI refuses a sign-in setting outside design 08 §5.3 in the compose auth service or `staging.plain.env`.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B16a | Cloud thread (Claude Sonnet): brought the compose auth rules, written by Claude Opus, onto main; review fixes. |
