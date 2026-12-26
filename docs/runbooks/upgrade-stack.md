# Runbook RB-UPGRADE-STACK: the Supabase stack and PostgreSQL (B100)

**Never run:** the vendored Supabase files have not been moved to a newer commit since they were chosen.

## Purpose

Move the self-hosted Supabase services to a newer upstream set.

## Trigger

Quarterly review; a security release of a stack service.

## Steps

One image of a patch release follows [RB-PATCH](patching.md). For the whole set, follow [DG 11, "The vendored Supabase compose"](../dg/11-upgrades-patching-rotation.md#the-vendored-supabase-compose):

1. `infra/scripts/supabase-docker-diff.sh <upstream commit, 40 characters>`.
2. Read upstream's `upgrades.json` of the new commit, every entry between the two releases.
3. Replace `infra/supabase-docker/` from the new commit, set `VERSION`, reconcile `docker-compose.cousj.yml`, `images.lock`, `.env.example` and `env-assemble.sh`.
4. One pull request; `compose-guard` and `stack-parity` run in it. Merge and read the staging deployment.

A new PostgreSQL image moves together with the Supabase CLI's pin. A new PostgreSQL **major** version has no script and no walk ([DG 11](../dg/11-upgrades-patching-rotation.md#a-postgresql-major-version)): do not start one without a rehearsal on a copy.

After a new Postgres image, read "After a Postgres image upgrade" in [the staging host runbook](staging-host.md). Check that the database can still call its functions: no new error in `job_runs` ([RB-JOBS](jobs.md)).

## Verification

`smoke: OK`; `ops-health` green; a sign-in, a photo upload and a push work on a phone.

## Rollback

Revert the pull request. If the database was changed by the new services, restore the pre-deploy dump ([DG 06c](../dg/06c-rollback.md)).
