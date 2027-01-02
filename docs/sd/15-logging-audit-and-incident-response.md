# 15 · Logging, audit and incident response

> Sources: 08 §24 (chapter 15); 08 §19 (RB-IR, §19.5). Written at: B51 (core), B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

Design: [08 §19](../design/08-security-privacy.md). Operations detail: DG [chapter 10](../dg/10-monitoring-and-alerting.md) and [chapter 13](../dg/13-incident-response.md).

## Log inventory

| Source                                            | Content and masking                                                                                                                            | Kept                            | State                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| `private.audit_log`                               | member ids, action code, changed fields, reason                                                                                                | design: 12 months               | Built; rows older than 12 months are removed nightly, except money actions and the newest row |
| Caddy access log                                  | addresses masked (/16, /32), query string removed, credential headers removed (`infra/caddy/Caddyfile.tmpl`; `tools/checks/caddyfile.test.ts`) | 14 days, 10 MiB files           | Built                                                                                         |
| Edge Function logs                                | short lines: function, outcome or counts, error code                                                                                           | container rotation              | Built. The design's shared allow-list logger is not                                           |
| Sign-in hook refusals                             | rule code and provider name only                                                                                                               | container rotation              | Built                                                                                         |
| Containers (database, API, auth, Realtime, proxy) | Docker `json-file`, 10 MB x 5 per container; the database logs DDL and slow statements                                                         | about 14 days at staging volume | Built in the compose file and deploy script; host values not read back                        |
| Error tracking                                    | none: no error server ([ADR 0017](../adr/0017-staging-host-and-stack.md))                                                                      |                                 | Not used                                                                                      |
| `private.job_runs`                                | job name, times, row counts, SQLSTATE                                                                                                          | 90 days                         | Built                                                                                         |

The design's test that searches all logs for e-mails, tokens and coordinates after an end-to-end run (PT-LOG-01) is partly built. In CI, a test runs a live trip on the local stack and searches its container logs for messages, labels, tokens, coordinates, names and e-mails (the local sign-in server logs names and e-mails at its local level). A nightly search of staging's logs is built and switched off. Not searched: the route server, proxy logs, database tables and dumps. The local test WAF lane checks only its own logs (`tools/waf/lane.int.test.ts`).

## The audit log

`supabase/migrations/20261018050000_b03c_audit_log.sql`; `supabase/tests/database/02-audit-log.test.sql`.

- Append-only: update, delete and truncate are refused by triggers; no API role has any access to the table.
- Each row carries a SHA-256 hash of the previous hash and its own content. `private.verify_audit_chain()` reports broken rows.
- Only catalogued action codes; moderation and role actions require a reason; a check refuses changed fields or reasons shaped like a coordinate, e-mail, phone number or token.
- Staff reads of a report, the conversation attached to it, a dispute, a member page, a member search and the audit log are recorded.
- `admin_list_audit` (admin with MFA): newest first, at most 50 rows a page, filtered by date, actor, action and entity; each read writes `audit.view`. An admin who is a party to a report, contest, block or decision does not learn from it what the other console reads keep from them (`80-list-audit.test.sql`; `81-audit-catalogue.test.sql` keeps the action codes and their writers in step).

Limits:

- The chain is tamper-evident against edits of some rows. It is not proof against someone with full database ownership rewriting all of it: no checkpoint hash is kept outside the database.
- The nightly retention job runs the verification before it removes audit rows older than 12 months, and removes none if the chain is broken (`private.purge_audit_log`, migration `20261225357500`). No separate alert reports a broken chain.
- The console's `/audit` page reads the trail through `admin_list_audit` (`apps/console/src/pages/audit/AuditPage.tsx`), and a report shows its own newest rows (`admin_entity_audit`). There is no export.

## Monitoring

- `ops-health` function: database reachable, notification backlog, stale jobs, backup age and disk use, and the map router when configured. Token-protected (`supabase/functions/ops-health/`).
- `uptime-probe` workflow: every two hours, host reachability and certificate dates; a failed run e-mails the maintainer. It runs only when the repository variables enable it; it has run against staging (for example [run 53149968031](https://github.com/christoyaz/cousj/actions/runs/53149968031), 1 Jan 2027, passed).
- Nightly `core-invariants` job: compares seat counts and bookings and alerts administrators.
- Hourly `export-sweep` records `files_overdue` if an export file outlives its life.
- Not built: log-based alerting, rate-limit abuse alerts, a staff alert for a failed wallet check.

## Security events (design 08 §19.3)

Recorded today: refused sign-ups and token rules (database log), role grants and revocations, consent changes, staff sessions, report views and moderation actions. A complete check against 08 §19.3's list has not been done.

## Incident response (RB-IR)

The runbook [RB-IR](../runbooks/incident.md) is written and **has not been walked**. The procedure, with what each containment step can and cannot do today, is DG [chapter 13](../dg/13-incident-response.md): triage, contain, preserve, notify, recover and learn.

- Lebanon's Law 81/2018 has no breach-notification duty (08 §19.5); the design adopts 72 hours to inform affected members, following the GDPR benchmark. Who sends the notice is USJ's decision.
- Report a vulnerability privately as [`SECURITY.md`](../../SECURITY.md) says.

TODO(docs): RB-IR walked on staging (B100); PT-LOG-01 on staging.
