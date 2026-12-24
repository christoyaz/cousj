# verified-mark-kept

B43, design 03 T-VER-7 (pgTAP `90-verified-mark-retention`, tests only). The "Verified" mark stays through the history job
with every trigger on, goes with a deleted account, and a new account for the same identity, provisioned by the two
sign-in hooks, starts unverified. Still owed: `job_retention_reliability` and `job_retention_moderation` do not exist
yet, so their "changes nothing" assertions come with them.

Red, with two faults planted on the local stack (a trigger that clears the mark when a trip loses its driver; the token
hook provisioning with `verified_at = now()`), then `supabase db reset`:

```
# Failed test 3: "T-VER-7: and both marks are as they were"
#         have: none 2026-01-01 08:00:00+00
#         want: 2026-01-01 08:00:00+00 2026-01-01 08:00:00+00
# Failed test 9: "T-VER-7: and the new account starts unverified"
#         have: true
#         want: false
Failed 2/9 subtests
```

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): T-VER-7, the Verified mark through retention, delete. |
