# b55-identity-columns

B55, RCM S-06: `private.identity_links` loses `email_domain` and `first_seen_at`, which nothing read.

## CHANGELOG

### Removed

- Two stored fields of the sign-in link that nothing used (the e-mail domain copy and a second first
  sign-in time).

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B55  | Cloud thread (Claude Sonnet): the column drop and its tests, waiting for a decision. |
