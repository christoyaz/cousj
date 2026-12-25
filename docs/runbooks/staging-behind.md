# Runbook: the nightly's "staging is behind main" check

`nightly.yml`, job `staging-behind` (design 09 §5.3; B21). It asks staging's `ops-health` which commit it runs and
turns red when `main` holds a change under `supabase/`, `apps/console/` or `infra/` that is over an hour old and
not on staging. It is off until the two steps below are done.

## Switch it on (the student)

1. In GitHub, open Settings, Environments, `staging-e2e` (deployment branch `main` only, no reviewer; make it if it
   does not exist) and add the secret `OPS_HEALTH_TOKEN`, the same value as on the staging host.
2. Under Settings, Secrets and variables, Actions, Variables: check that `STAGING_PUBLIC_DOMAIN` is set and add
   `STAGING_BEHIND_CHECK` with the value `on`.
3. Run the `nightly` workflow by hand and read the job's one line: it starts with `PASS`.

## When it is red

- `staging is behind main`: open the last `deploy-staging` run. A failed or rolled-back deploy names its failing
  check; fix that. If no run exists for the newest commit, run `deploy-staging` by hand for `main`'s head.
- `which is not a commit of main`: staging was given a commit from elsewhere; run `deploy-staging` by hand.
- `ops-health could not be read`: see `docs/runbooks/uptime-probe.md`; a `status 401` is a token that differs from
  the host's.
