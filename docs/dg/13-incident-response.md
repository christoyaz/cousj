# 13 · Incident response

> Sources: RB-IR (design 08 §19.5), design 08 §19.1, §20.14 (reports kept permanently), §25; design 01 §14; the audit chain (`private.verify_audit_chain`, design 03 §1.7); `infra/scripts/deploy.sh`, `restore.sh`, `host-audit.sh`; chapters 03, 06c, 09, 10 and 11; `SECURITY.md`. Written at: B52 (core draft), B100 (RB-IR), B108 (final). Updated Wed 23 Dec 2026 against `main`.

**Draft status.** The runbook [RB-IR](../runbooks/incident.md) is written and **has not been walked** on staging. This chapter gives its five steps, as the design fixes them, against the tools the repository has today. It marks what is NOT BUILT so that nobody finds out in the middle of an incident. A line marked UNVERIFIED has no run behind it. This is not legal advice.

An incident is anything that puts members' data, the service's integrity or members' safety at risk: a leaked secret, an account taken over, a bug that shows one member another's data, a compromised host, a failed deployment that damaged data. A routine failed deployment that rolls back by itself is not one: chapter 06c is enough.

## The five steps

The design's runbook is five steps, in this order (design 08 §19.5): **triage, contain, preserve, notify, recover and learn.** Keep a written timeline from the first minute: what you saw, what you did, at what time (Beirut time and UTC), and who did it. It is the first draft of the post-mortem.

### 1. Triage

Answer four questions, in writing:

1. **What happened?** The symptom and how it was noticed (the watchdog, a report in the console, a member, a tester, the `SECURITY.md` channel: GitHub's private vulnerability report).
2. **Since when?** The first time the problem can be seen: the logs of the container (`docker compose … logs <service>`, 10 MB × 5 files each, chapter 10), `journalctl`, the audit log in the database, the commit that ran then (`readlink /opt/cousj/current`).
3. **Which data?** Match it to a row of the data inventory (`docs/data-inventory.yaml`; SD chapter 6): what kind of data, whose, how much.
4. **Which environment?** Production, staging or a developer's machine. Staging holds fictitious data only: it is still an incident for the project (a leaked key may open production), but no member is affected.

### 2. Contain

Stop the harm first, and keep what you will need as evidence (step 3) before you restart or delete anything. The design lists these levers. What each one is, today:

| Lever (design 08 §19.5)                         | What exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | State                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| End one member's sessions                       | A moderator can suspend a member, and an administrator (after a fresh sign-in) can ban one, in the console (the audited `admin_apply_sanction`). From then on the account is refused by every function, and the member's phone is told. The access token itself lapses within its lifetime (`JWT_EXPIRY`, 3600 s on staging).                                                                                                                                                                                                       | Built. No way to revoke a token at once (UNVERIFIED). |
| End every member's sessions                     | None as a command. Stopping the front door ends service for everyone: `docker compose stop api-gw caddy` (the names are the services of chapter 01). Rotating the signing keys would invalidate every token, but it is a change to the host's file and a deployment, and no runbook has been walked.                                                                                                                                                                                                                                | **NOT BUILT** as a tested lever. UNVERIFIED.          |
| Switch the wallet off                           | `wallet.enabled` and `features.wallet` default to off (once on, `wallet.enabled` is not editable in the console: turning it off takes a migration); the production host refuses the fictitious wallet service (chapter 12, section 6). There is no real money in this project.                                                                                                                                                                                                                                                      | Off by default.                                       |
| Switch a feature off                            | The extras' `features.*` rows are read-only in the console: changing one takes a migration. The one editable switch is `features.live_location`, the privacy lever for live sharing, on the console's App settings page through the audited `admin_update_settings` (an administrator with MFA and a reason). **No console sign-in has been run on a host** (chapter 07), so the page is unproven there. Editing `app_settings` by hand bypasses the audit trail: do it only as a recorded exception, with a second person present. | Built; UNVERIFIED on a host. Hand edit UNVERIFIED.    |
| Put the app in maintenance                      | `app.maintenance` (chapter 06c). Same page, same state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Built; not usable yet.                                |
| Rotate the affected secrets, all at once        | Chapter 11 and RB-03. The host's file is the one source; `env-assemble.sh --force` is for a rebuild and would lock a running database out, so it is not the tool (chapter 03). A leaked deploy key is replaced as chapter 02 says.                                                                                                                                                                                                                                                                                                  | Partial. No rotation has been walked.                 |
| Block a key or an address at the proxy          | At STI's firewall or WAF, or the provider's firewall (chapter 02). Caddy holds only the list of trusted proxy addresses (`TRUSTED_PROXY_CIDRS`), no block list.                                                                                                                                                                                                                                                                                                                                                                     | Block list in Caddy **NOT BUILT**.                    |
| Take the service down                           | `docker compose stop` of the services, keeping the database (`db`) up. The data stays. A normal `deploy.sh` brings everything back (chapter 06a).                                                                                                                                                                                                                                                                                                                                                                                   | Built.                                                |
| Roll back a bad release                         | Chapter 06c.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Built (some parts UNVERIFIED).                        |
| A moderator's or administrator's role is abused | The console's Staff page revokes a role through `admin_revoke_role` (audited; an administrator with a fresh sign-in). It too waits for the console sign-in to be finished; calling the function by hand is UNVERIFIED.                                                                                                                                                                                                                                                                                                              | Built; not usable yet.                                |

If a secret may have left the project's hands (a pushed file, a screen share, a lost laptop), treat every secret that file or machine held as leaked, whatever the other signs say.

### 3. Preserve

Evidence first, then change.

- **Copy the logs** before a restart or a prune: `docker compose … logs --no-log-prefix <service> > <file>` for each service, and `journalctl --since <time> > <file>`. They hold no member's coordinates, tokens, e-mail addresses or message bodies by design (design 08 §19.1); read a sample before you send them anywhere, because that rule is only as good as the code.
- **Take a database dump** of the state as it is: the command of chapter 06c, move 3, step 2 (`pg_dump -Fc --create` through the `db` container, into a file with mode 0600 outside `backups/pre-deploy`). Do not restore anything before you have it.
- **Hold the reports and evidence.** Opening a report sets `legal_hold` on the chat it concerns, and a contest does the same for the booking's chat; the index that selects chats for purging excludes a held one. The nightly `privacy-retention` job (00:15 UTC) **deletes chats past their purge date**; it keeps a chat that an open report names or whose booking or trip has an open contest, and a chat with `legal_hold` goes only once its reports are all closed and `chat.purge_after_trip` days have passed since the last one closed. The same job removes member ids from trips that ended 12 months ago, except trips that a report or contest names. Nothing else is held by a flag: a position or a log is not. Do not close or dismiss a report that relates to the incident until the post-mortem says so, and take that dump before the next nightly run.
- **Check the audit log's chain.** The audit log is hash-chained (design 03 §1.7). `private.verify_audit_chain()` lists any row whose chain is broken; run it, and keep its output. An export of a range together with the checkpoint hash, as the design asks, is **NOT BUILT**: until it is, copy the rows with `psql` from the dump and note the hash of the last row before the range.
- **Do not wipe the host** (a rebuild is a last resort). A disk image taken by the provider or STI before a rebuild keeps the evidence.

### 4. Notify

- **Inform STI and USJ's data controller at once.** The contact of the repository's maintainer is `SECURITY.md` (GitHub's private vulnerability report); STI's own contacts are in STI's records, not in this guide.
- **Members.** Lebanon's Law 81/2018 has no breach-notification duty. The design adopts the GDPR benchmark: **inform the affected members within 72 hours** when their data is involved (design 08 §19.5). What the message says, who sends it and through which channel are decisions for USJ's controller with the DPO. This project never sends a message to anyone: the repository drafts, STI sends.
- **The DPO and the RSSI** are told, because USJ's policy keeps incident reports permanently (design 08 §20.14).
- Keep the notification text free of secrets and of personal data about third parties.

### 5. Recover and learn

1. **Fix** the cause. A code fix goes through a pull request like any other (chapter 06b); if a release is bad, chapter 06c. If a member's data was changed or lost, chapter 09 for a restore, and the replay of account deletions after it (**NOT BUILT**, B43).
2. **Retest.** The self-test attack list (design 08 §25) is the checklist of what the fix must still hold against; add a **regression test** for the new case.
3. **Write the post-mortem** within a week: the timeline, the cause, what worked, what did not, and the fixes. It holds no secret and no real personal data. USJ's retention policy keeps it permanently, so it goes to the RSSI at the hand-over (design 08 §20.14).
4. **Rotate** anything that was exposed, and check the maintenance calendar (chapter 15) for what the incident taught.
5. **Close** the incident only when the fix is deployed, the smoke test passes, and the monitoring (chapter 10) is quiet.

## Specific cases (short)

- **A lost authenticator** of a staff member: [RB-MFA-RESET](../runbooks/mfa-reset.md): STI deletes the factor and the person's sessions with database access and writes the audit row by hand, with the ticket number as the reason. Never run on staging.
- **A deletion request** during an incident: the member deletes the account in the app; a member who cannot sign in has it recorded by an operator after proving who they are ([runbook](../runbooks/deletion-requests.md)).
- **A leaked secret in a commit:** the repository's secret scanner refuses most such pushes; if one reached the public repository, treat the secret as public (rotate it) and do not try to hide it by rewriting the history of `main` (the repository's rules forbid that); record the incident.
- **The host is down:** chapter 10 (what the watchdog tells you), then chapter 09 for a rebuild.
- **A report of a danger to a person:** this is a safety matter, not a technical one. Follow the moderators' procedure of the administration guide (AG chapter 03, a stub at this draft's date) and USJ's escalation path (OQ-EB-21).

## Verification

- The timeline, the dump, the log copies and the audit-chain output exist and are stored where STI keeps incident records.
- The post-mortem is written, reviewed by STI and sent to the RSSI.
- The fix is deployed, with its regression test, and `smoke: OK`.

## Rollback

An incident response has no rollback of its own. A containment step is undone by reversing it: restart what you stopped (`deploy.sh` of the current commit), restore the member's account in the console (`admin_lift_sanction`, which lifts a sanction), or remove a firewall rule.
