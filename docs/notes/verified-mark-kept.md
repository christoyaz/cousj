# verified-mark-kept

B43, design 03 T-VER-7 (pgTAP `90-verified-mark-retention`, tests only). The "Verified" mark stays through the history job
with every trigger on, goes with a deleted account, and a new account for the same identity, provisioned by the two
sign-in hooks, starts unverified. `job_retention_reliability` and `job_retention_moderation`, deleting old late
cancellations, reports and warnings of verified members, leave the mark as it was.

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

Red for the two newer jobs, with a trigger planted that clears the mark when a late cancellation or a warning is deleted:

```
# Failed test 5: "T-VER-7: which leaves both Verified marks as they were"
#         have: none none
#         want: 2026-01-01 08:00:00+00 2026-01-01 08:00:00+00
# Failed test 7: "T-VER-7: and both marks are still as they were"
#         have: none none
#         want: 2026-01-01 08:00:00+00 2026-01-01 08:00:00+00
Failed 2/13 subtests
```

Test 7's red follows from test 5's: the marks cleared by the first trigger are not restored in between, so this run does
not separately show that test 7 catches the moderation job.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): T-VER-7, the Verified mark through retention, delete. |
