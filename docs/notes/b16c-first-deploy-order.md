# b16c-first-deploy-order

The first staging deploy (Actions run 50792307191, commit 5b1ddfd7) stopped at migration `b12_realtime`: `relation "realtime.messages" does not exist`. Two fixes in `deploy.sh`, both found and proven by running the whole script on a fresh database in a cloud VM.

Notes as built:

- Cause 1: only Realtime's own tenant migrations create `realtime.messages`, `realtime.topic()` and `realtime.send(jsonb, text, text, boolean)`, and the script started the stack after the migrations. Now, before them, when any of the three is missing, `deploy.sh` runs `up -d --wait realtime`, then polls (up to `COUSJ_REALTIME_WAIT_SECONDS`, default 300, every 2 s) until all three exist, and dies with a message that names `docker logs realtime-dev.supabase-realtime` if they do not (a failed first deploy then stops the stack and keeps its data). A healthy container is not the test: its health route answers while its migrations still run. Where all three exist (a later deploy) nothing changes.
- A psql error while the script asks whether the three exist stops the deploy with its own message (it is not read as "missing").
- Cause 2, found by the real run after fix 1: Realtime seeds its tenant `realtime-dev` with upstream's defaults at every start (`SEED_SELF_HOST`), so the tenant row `deploy.sh` wrote before `restart realtime auth functions` was lost (`private_only` false, default limits) and the smoke test failed on a real stack. The row is now written after the restart and the final `up -d --wait`. Proven by hand on the real container: after the update `t|7`, after `restart realtime` `f|200`.
- Proof (cloud VM, a scratch `COUSJ_ROOT` made by `env-assemble.sh` with random throwaway values, a self-signed certificate for `proof.example.test`, a local git repository as `COUSJ_REPO_URL`, nothing sent to the real staging host, DuckDNS or Let's Encrypt): the old `deploy.sh` on a fresh database fails with the staging error at `b12_realtime`; run again with the fixed script on the data that failed run left, it applies the rest, the stack comes up, the smoke test passes 16 of 19 checks and the `current` link is switched (the 3 left are the functions runtime and its two ops-health checks, see below); a second deploy on top changes nothing about Realtime.
- NOT proven in the VM (its proxy re-signs TLS, caps open files at 20000, and cannot reach the image hosts of Keycloak and imgproxy): the functions runtime (it fetches `jsr.io` at start, the host needs that network), the pooler (Supavisor), Keycloak (`idp-dev`) and the branch of `deploy.sh` that makes its database, imgproxy, and Caddy asking Let's Encrypt (files mode was used). The harness gave the console build and the Caddy image build the proxy's CA by hand, and left `systemctl` out (stub); none of that is repository code.
- Residual window: from the restart of Realtime until the tenant row is written, and up to 30 s after it (Realtime caches the tenant it served last), the tenant is the seeded one (public channels allowed, upstream's limits); channel data stays behind the policies of `realtime.messages`. Before this change the row stayed wrong for good.
- Left, not fixed here: a start of Realtime outside a deploy (a crash, a reboot) seeds the tenant row again, so `private_only` and the limits are upstream's defaults until the next deploy (NOT BUILT: a re-apply on start, or an `ops-health` check of the row). Channel access still rests on the policies of `realtime.messages`.
- A failed first deploy leaves the old scripts in `/opt/cousj/bin` (they are replaced only after a smoke test passes): the runbook says to update the checkout and run `bootstrap-host.sh` again.

## CHANGELOG

### Fixed

- B16c: the first deploy on a fresh database starts Realtime before the migrations and waits for its tables (`realtime.messages`, `realtime.topic()`, `realtime.send()`), and writes the Realtime tenant row after Realtime's last start of the run.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B16c | Cloud thread (Claude Sonnet): fixed the first-deploy migration order and the tenant row, proved by running the whole `deploy.sh` on a fresh database in a VM. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                   | Recorded in full                                  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Mon 21 Dec 2026 | B16c | Decided by Claude (the student asked for the first fix on 21 Dec): `deploy.sh` starts Realtime alone before the migrations only when its three objects are missing, polls with a time limit, and writes the tenant row after Realtime's last start, since Realtime seeds it at each start. | `infra/scripts/deploy.sh`, `host-scripts.test.ts` |
