# b23-staging-demo-reset-api

Part 2b of the staging demo reset (B23): what the reviews of the host script left owed. Still not run on staging and not wired into the deploy; `deploy.sh` and `lib/` are unchanged.

Notes as built:

- For a `reset`, `infra/scripts/demo-reset.sh` stops `auth`, `rest` and `functions` before the transaction and starts them again (`up -d --wait --no-recreate`) on every way out, a signal included. A service that does not come back, or a stop that fails, ends the run non-zero with a message; `check` stops nothing.
- After the commit it empties the private `exports` bucket through the Storage API, by a Node script piped on standard input into the storage container, which reads the container's own `SERVICE_KEY`: no key passes through the host script, and none is on a command line. The start of the services runs under `timeout` (300 s, `COUSJ_DEMO_START_SECONDS`), in its own process group with its output in a file, because `docker compose` handles INT and TERM itself and a closed pipe would abort it; a signal in the transaction ends the run with 143 and says the outcome is unknown. A failure there says the demo data is loaded and to run the reset again.
- Left as they were: pg_cron jobs inside the database keep running; the tables that keep a member id with no foreign key (`consents.user_id`, `audit_log.actor_id`, `notification_outbox.recipient_id`) are safe because no member is left for a job to act on and the API is stopped. Design 09 §5.7's `logs` argument is not built, and the nightly's restricted key with its sudoers line is the student's.
- Proofs: `tools/checks/demo-reset-script.test.ts` (39 tests: the order generate, stop, psql, exports, start; the clean-up on a failed psql, a failed stop, INT, TERM and HUP both in the transaction and while the services start (the stand-in `up` handles INT and TERM itself, as compose does), a closed reader, a hang-up with the output closed, two signals in a row, and a start that never finishes (a second signal inside the first half millisecond of the clean-up cannot be tested reliably; it is covered by ignoring the signals from the first one on); the bucket script run against a stand-in Storage API that pages, including 480 files, and fails on a bad listing or delete). The bucket script also ran in the local stack's real storage container: it emptied 4 uploaded files in two folders and was a no-op on a second run. Not proven: the pinned storage image `v1.98.7` on the staging host, and a run of the whole script there.

## CHANGELOG

### Changed

- B23: `infra/scripts/demo-reset.sh` stops sign-in and the API during a reset and empties the exports bucket; not run on staging yet.

## AI-USAGE

| Date            | Step | What was done                                                                                                |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the API stop and the exports-bucket emptying of the staging demo reset script. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                            | Recorded in full              |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Tue 22 Dec 2026 | B23 | Decided by Claude (technical): the reset stops `auth`, `rest` and `functions` for its duration and empties the exports bucket after the commit, using the storage container's own key, so no secret passes through the host script. | `docs/runbooks/demo-reset.md` |
