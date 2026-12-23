# b40-ban-key-guard

A deploy no longer replaces the ban-list key while a ban stands (B40).

The host needs nothing new: `BAN_HASH_KEY` in the host environment file, as today. If it is empty or missing, the
deploy stops at the preflight, as today. If its value differs from the Vault's `ban_hash_key` while
`private.banned_subjects` has a row, or the ban list cannot be read, the deploy stops before any migration or Vault
write and the previous release keeps running. The same condition is checked again in the Vault write's own transaction, so a ban placed during the
deploy is not voided either. The check is in `deploy.sh`, so it applies from the deploy after the
one that lands it (the host installs the new script at the end of a good deploy).

## CHANGELOG

### Security

- B40: a deploy refuses a changed `BAN_HASH_KEY` while bans stand.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B40  | Cloud thread (Claude Sonnet): the deploy's ban-key check and its host-script tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                    | Recorded in full   |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Wed 23 Dec 2026 | B40 | Decided by Claude (security; 08 §17.1). `deploy.sh` stops when `BAN_HASH_KEY` differs from the Vault's key while a ban stands, since re-hashing is not built. With a ban and no Vault entry it goes on and writes the entry: sign-up is refused until then. | DG 11; `deploy.sh` |
