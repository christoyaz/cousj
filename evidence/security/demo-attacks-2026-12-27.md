# B50: the attack script on Sunday 27 December 2026

`bash security/demo-attacks.sh` on the local stack (`pnpm dev:up`, `pnpm db:reset`), fictitious data, `main` at
`b9e81354990c6b325bf3222681d7cd45f7c84e01`, in a cloud machine, run by another cloud thread. The first try could not
start (sign-in refused): `db:reset` clears the local sign-in allow-lists, so `node tools/keycloak/auth-gucs.ts` was
run once before this run.

```text
refused     Read member profiles without signing in
            HTTP 401 42501
refused     Read another member's private profile
            HTTP 200 0 rows
refused     Write a trip's status directly
            HTTP 403 42501; the trip is still in_progress
refused     Give the admin role to oneself or a friend
            insert: HTTP 403 42501; admin_grant_role: HTTP 403 PT403 errors.forbidden
NOT BUILT   Forge or replay a wallet event (X6)
            not built yet: nothing to attack
NOT BUILT   Spend the same wallet money twice at once (X6)
            not built yet: nothing to attack
refused     Listen to another trip's live position
            the join was refused
refused     Send a position inside an arrival event
            HTTP 400 PT400 errors.invalid_input; arrival events kept: 0
refused     Send a price with a seat request
            HTTP 400 PT400 errors.invalid_input expected_price_minor

Every attempt that can run was refused.
```
