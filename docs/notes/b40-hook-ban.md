# b40-hook-ban

Sign-in hook rule B8: a banned identity cannot create a new account (B40).

## CHANGELOG

### Security

- B40: the sign-up hook refuses a banned identity, also after its old account is deleted (rule B8).

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B40  | Cloud thread (Claude Sonnet): sign-up hook rule B8, T-HOOK-BUC-08 in pgTAP and on the live sign-in. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B40 | Decided by Claude (security; 08 §5.5 B8, §13.3). The Before User Created hook refuses an identity whose keyed hash is in `private.banned_subjects`. It computes the hash only while a ban row exists: a host with no ban needs no `ban_hash_key` to sign members up, and a ban cannot be written without the key. With a ban and no key, every sign-up is refused. The token hook applies B8 again at C3, before the first provisioning (review round 1: an account deleted between GoTrue's check and its insert was provisioned as active). An existing account is not changed: a banned member still gets a token marked `banned` (C7). | 08 §5.5 |
| Wed 23 Dec 2026 | B40 | Decided by the PC manager (on the student's delegation, 23 Dec): the first sign-in token may also refuse a banned identity, since it only makes sign-in stricter. A banned member who still has an account signs in as before and sees the restricted page; no new data is stored.                                                                                                                                                                                                                                                                                                                                                         | 08 §5.5 |
