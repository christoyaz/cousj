# 06 · Personal data protection

> Sources: 08 §24 (chapter 6); 08 §20, §20.14; `docs/data-inventory.yaml` (⚙ by `tools/docs/inventory.ts`, 09 §9.3). Written at: B51 (core), B106 (USJ's policies, the processors for the DPO, the WAF-log row, the Law 81/2018 re-check; complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

This chapter is not legal advice. It gives USJ's legal service what it needs to decide. The design is [08 §20](../design/08-security-privacy.md); this chapter says what the code does today.

**Summary of the gaps.** Access and export are built. Account deletion can be started in the app and is completed by the database; there is no web deletion page (B43), and the only legal texts a migration publishes are demo drafts, on a database already marked as staging or local. All data used so far is fictitious (08 §22).

## Roles and law

In the competition build no real personal data is processed, so no controller duty arises. If USJ adopts CoUSJ, USJ is the controller and STI the operator (08 §20.1). The reference law is Lebanon's Law 81/2018, with the GDPR as the benchmark. The design records a re-check of the law on 7 Oct 2026, with its sources (08 §20.2); it is to be repeated at B106.

**Re-check of Fri 1 Jan 2027 (web search and two secondary sources, no official gazette read).** [lebaneselegislation.com](https://lebaneselegislation.com/en/law/278573/) (page updated 25 Sep 2026) records no repeal of Law 81/2018 and shows no amendment; [Privacy Law Hub](https://privacylawhub.com/global-privacy-laws/lebanon-law-81-2018-electronic-transactions-and-personal-data) (reviewed 20 Sep 2026) lists it as in force. The search found no amending law. This does not prove that there is none; USJ's counsel confirms it before any real use.

| Law 81/2018 article (short)         | What main does                                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 85 rights apply to all              | Export is self-service. Deletion: the app screen, the request and the completion are built (B43); the web page is not.                                                                                               |
| 86 no solely automated judgement    | Sanctions and late-arrival contests are decided by staff (`supabase/tests/database/55-sanctions.test.sql`, `75-late-decision.test.sql`). Late marks are recorded automatically and can be contested; no money moves. |
| 87, 91 minimisation, sensitive data | No column for phone, gender, birth date or health (see "Not collected"). Every column is listed in the inventory, checked in CI (`security/inventory-check.ts`).                                                     |
| 88, 89 information                  | A migration publishes a demo draft of the privacy notice where the database is already marked as staging or local; none is approved for real use.                                                                    |
| 90 retention                        | Partly built (see "Retention").                                                                                                                                                                                      |
| 93 security                         | This dossier.                                                                                                                                                                                                        |
| 94(7) consent                       | Versioned, append-only consent records (below). Whether this exempts from declaration is for USJ's counsel.                                                                                                          |
| 95, 96 declaration                  | Draft, not approved, nothing filed: [Annex C](annex-c-law-81-declaration.md).                                                                                                                                        |
| 99, 100 access and copy             | Built: the data export, with the staff reads of the member's data.                                                                                                                                                   |
| 101 correction and erasure          | Profile edit is built. Erasure is built: the app screen starts it (B43). There is no web page.                                                                                                                       |

## USJ's policies and the DPO

The design lists USJ's data-protection-by-design policy (18 Oct 2022), its retention policy (22 Feb 2023) and its staff confidentiality commitment (23 Feb 2022), with what each requires of CoUSJ and their sources: [08 §20.14](../design/08-security-privacy.md).

- **The repository records no DPO approval, requested or given.** The design records the student's decision that production would start with the external services on while approval is pending, and that the dossier states this as a deviation for STI to accept (08 §20.6).
- The retention row for USJ's « Calendrier de conservation » is drafted in 08 §20.14. It describes the target schedule, not what runs today.
- USJ's retention policy keeps backup tapes for 5 years. The design's default is to keep CoUSJ's backups off those tapes and asks STI to confirm (08 §20.14).

## GDPR benchmark

The article-by-article design is 08 §20.3. Built today: purpose per column in the inventory, export (Art. 15, 20), profile correction (Art. 16), consent withdrawal (Art. 7(3)), private-by-default choices such as no phone number and live positions never stored (Art. 25). Erasure (Art. 17) is built, with an app screen and no web page. The audit log is purged at 12 months (Art. 5(1)(e)). Not built: a breach runbook (Art. 33; see [chapter 15](15-logging-audit-and-incident-response.md)), a signed DPIA (Art. 35).

## Data inventory

The source of truth is [`docs/data-inventory.yaml`](../data-inventory.yaml): one entry per column, for 67 tables on Fri 1 Jan 2027 (43 in `public`, 19 in `private`, 4 in `wallet` and one of the sign-in service; [generated inventory](../generated/data-inventory.md)), with purpose, sensitivity, source, who sees it, legal basis, retention, the job that enforces it and what happens on deletion. CI fails on a column without an entry. A retention or deletion value in that file states the intent; where the job is named as "to add", nothing runs yet; `svc.delete_account` runs for a requested deletion.

The inventory as tables, one per database table, is in [docs/generated/data-inventory.md](../generated/data-inventory.md). `tools/docs/inventory.ts` generates it (`pnpm docs:gen`), and `pnpm docs:check` fails when it is stale.

## Not collected

Date of birth, national ID, licence or insurance documents or numbers (attestations only), phone numbers, gender, health or accessibility needs, contacts, the photo library, background location, stored live positions, advertising identifiers, analytics or tracking events (08 §20.5). The app has no analytics or crash-reporting library (`apps/mobile/package.json`). It stores a push token per device, which the iOS privacy manifest declares as a device identifier, not used for tracking (`apps/mobile/app.config.ts`).

## Third parties

| Recipient                                         | What it gets                                                                      | State on main                                                                                                                                                |
| ------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Expo Push, then FCM or APNs                       | Push token; a generic text with no name, place or message; ids                    | Built (`supabase/functions/_shared/push-text.ts`). APNs not tried.                                                                                           |
| Google Maps or Waze (« Naviguer »)                | Stop coordinates, from the driver's phone, when the driver taps                   | Built (`apps/mobile/src/features/trip/navigate.ts`)                                                                                                          |
| Google Maps (« See live traffic »)                | The campus point only, when a driver or passenger taps; off until switched on     | Built (`apps/mobile/src/features/trip/screens/LiveTrafficButton.tsx`)                                                                                        |
| Map tiles                                         | The phone's IP address and the area viewed                                        | Self-hosted by default (`map.tiles_source = self`). An admin can switch to the public OpenFreeMap tiles, which then receive both.                            |
| Traffic provider                                  | Rounded stop coordinates, no member id                                            | Not built; the code always uses `none`                                                                                                                       |
| Backup storage (Azure, the student's own account) | An encrypted copy of the database and stored files, without the data export files | `infra/scripts/backup.sh`; first passing scheduled staging backup on 24 Dec 2026 at 00:30 UTC, reported by the project owner (decisions log; no output kept) |
| Staging host (cloud VM)                           | Fictitious data only                                                              | ADR 0017                                                                                                                                                     |
| E-money partner                                   | None                                                                              | Not built (X6)                                                                                                                                               |

### Processors that need the DPO's approval

USJ's data-protection-by-design policy allows no personal data in a third-party or cloud solution without the DPO's agreement. The design ([08 §20.6](../design/08-security-privacy.md)) lists which recipients need it before production sends them real personal data. **The repository records no approval, requested or given.** The student decided that production would start with these on while the request is pending; that departs from the policy's wording and is a risk for STI to accept or refuse.

| Recipient                                  | Personal data it would get                                                    | Approval  | If refused                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------- | --------- | ---------------------------------------------------------- |
| Expo Push, then FCM or APNs                | push token, generic text, ids                                                 | Not given | push is switched off; the in-app inbox still works         |
| Any cloud host or cloud backup target      | the whole database, or an encrypted copy of it                                | Not given | host and keep backups on USJ's own servers (proposed here) |
| USJ's WAF, only if it is a cloud service   | all traffic after TLS: tokens, coordinates and message text                   | Not given | an on-premises WAF instead (proposed here)                 |
| Traffic provider (only if ever configured) | rounded stop coordinates and a departure time, no member id; not built        | Not given | `traffic.provider` stays `none`                            |
| E-money partner (X6, not built)            | opaque link references                                                        | Not given | the wallet stays switched off                              |
| Public map tiles (OpenFreeMap fallback)    | the phone's IP address and the area viewed; only if an admin switches to them | Not given | tiles stay self-hosted (proposed here)                     |

The design sends the DPO the assessment note on live location under the same rule ([chapter 10](10-live-location-and-arrival.md), [Annex E](annex-e-dpia-lite.md)).

## WAF logs

A WAF sees every request after TLS, so its log is a personal-data sink ([08 §19.1, §20.4](../design/08-security-privacy.md)).

| Log                                         | What an entry holds                                                                                                                                                            | Who reads it                                                                                                        | Kept                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| The project's test WAF (`infra/waf/`)       | id, time, method, path shape, blocked flag, rule ids and known argument names; no matched value, header, body, status or client address                                        | the person running it; for a CI run, anyone who can open the public repository's Actions run (fictitious data only) | on a developer machine until the container is removed; the CI report is kept 30 days (the design says 14). Not on any host |
| USJ's WAF in production (not the project's) | what STI configures. The [integration sheet](annex-i-waf-integration-summary.md) asks for tokens, codes, coordinates and free text to be masked and no WebSocket frames logged | STI security only                                                                                                   | 30 days or less, as asked; STI decides                                                                                     |

## Retention

`private.job_privacy_retention` runs nightly at 00:15 UTC (migration `20261222230000_b43_privacy_retention.sql` and later re-creations). Its steps, periods and tests are listed in the technical documentation, [data model, Retention](../td/04-data-model.md#retention). In short:

| Data                                                                                                              | Period                                                            | State                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data exports                                                                                                      | File 24 h; row 30 days after expiry, or after a failed request    | Built                                                                                                                                                      |
| Sign-in service log, sign-in records of ended sessions, counters and keys                                         | 30 days; at once; 48 h and 7 days                                 | Built                                                                                                                                                      |
| Chat messages                                                                                                     | 30 days after the trip, held while a report or contest needs them | Built                                                                                                                                                      |
| Exact places of past trips, saved routes, pins, ride requests that came to nothing, live sessions, arrival events | 24 h to 30 days (a pin 7 days)                                    | Built                                                                                                                                                      |
| Notifications and push tokens                                                                                     | 90 days                                                           | Built                                                                                                                                                      |
| Reports, sanctions, contests, reliability marks                                                                   | 12 months                                                         | Built                                                                                                                                                      |
| Trips and bookings                                                                                                | Member ids removed after 12 months                                | Built                                                                                                                                                      |
| Consents of a deleted member                                                                                      | 12 months after the deletion                                      | Built                                                                                                                                                      |
| Audit log                                                                                                         | 12 months in the design                                           | Built: rows older than 12 months are removed nightly, except money actions and the newest row                                                              |
| Database backups                                                                                                  | 7 daily and 4 weekly snapshots                                    | Scripted; a scheduled staging backup passed on 24 Dec 2026 (owner-reported, no output kept); restore drill on the local stack only, no restore on the host |
| Pre-deploy dumps on the host                                                                                      | The last 5 deploys, no time limit                                 | Scripted (`infra/scripts/deploy.sh`), not encrypted                                                                                                        |

The in-app page "What CoUSJ keeps about you" states the chat and 12-month periods. Both jobs are on main, with two differences: an open contest also holds a chat (and a reported chat stays 30 days after its last report closes), and a trip with a report or contest row keeps its member ids after 12 months.

## Ratings (X4, switched off)

Behind `features.ratings`; nothing is collected while it is off. With it on, one row per rater per completed seat holds stars, fixed tags, the ride, both members and times (`public.ratings`; each column is in the inventory), and the member's averages and counts are kept in `public.profile_private`, in columns no client can read.

- **Retention.** The nightly job removes the ride and the rater from a rating and resets its times 12 months after the ride (a trip with a report or contest keeps them); the rated member keeps the stars (`84-ratings.test.sql`).
- **Deletion.** `svc.delete_account` takes the deleted member off the ratings they gave and received; the other side's totals stay.
- **Export.** The member's export holds the ratings they gave and only the count and average of those received, revealed ones only (`private.export_data`).
- **Notice.** The published demo notice says the app has no ratings. A new version is a legal text for the student to approve before the flag goes on ([G-X4](../gates/G-X4.md)).

## Consents and attestations

- `public.consents` is append-only; each row has a purpose, a text version, grant or withdraw, and a time. Purposes: charter, privacy notice, pin location, live location, notifications, wallet terms. `record_consent` is limited per day.
- The Consents page shows and withdraws them (`apps/mobile/src/features/privacy/screens/ConsentsScreen.tsx`). Withdrawing live location blocks future publishing; it does not stop a trip under way.
- 18+ and driver attestations are stored with their text version.
- **The legal texts are the student's to write.** An admin call to publish a new version exists (`80-admin-reference-data.test.sql`), with no console page. A migration (`20261223137000_b45_demo_legal_texts.sql`) publishes demo drafts of the charter, privacy notice and live-location notice (`charter@v1`, `privacy@v1`, `live_location@v2`) only on a database whose `app.env` was already `staging` or `local` when it ran, so a new database gets none; the normal local stack has only a placeholder live-location notice (`supabase/seed/local-placeholders.sql`). USJ has not approved the drafts and no lawyer has reviewed them.

## Export

Built (B43). The member asks on the "Download my data" page; `export-my-data` builds a zip (a JSON file and a script-free HTML summary), stores it in the private `exports` bucket for 24 hours and returns a link valid 15 minutes. One request a day. It holds the member's own rows and no other member's name or id, and lists staff reads of the member's data with the staff role and reason, never the staff member (`private.export_data`; `52-export-account.test.sql`, `supabase/functions/export-my-data/export.test.ts`). Reads of a report about the member are left out, so that the member does not learn it exists. The app downloads the file into its own cache and opens the phone's share sheet (`ExportRoute.test.tsx`). iOS removes the copy when the sheet closes; Android keeps it until the next export, visit to the page, app start or sign-out (`apps/mobile/src/lib/export-file.ts`, `sign-out-here.test.ts`). Not checked on a device.

## Account deletion

The database part of the request is built (`request_account_deletion`, `get_deletion_blockers`, `supabase/migrations/20261222410000_b43_account_deletion_request.sql`; `80-account-deletion-request.test.sql`). A request needs a sign-in no older than 10 minutes. At once it cancels the member's trips and seats that have not started, their pending requests, open pins and repeating trips, signs them out (an access token already issued still lives until it expires, at most an hour) and records an audit row; a trip in progress is kept until it is over. The account is then _scheduled_, due ten days after the request: it can start nothing (refusal `account_inactive`, reason `deletion_scheduled`), it has no staff powers, and the last admin who can act cannot request it (`last_admin`). Suspended and banned members can request it too. Completion is built in the database: every ten minutes `private.job_complete_deletions` calls `svc.delete_account`, which in one transaction deletes the profile and the sign-in account and removes the member's entries in the sign-in service's log (`20261224100000_b43_deletion_open_report.sql`, `20261224105000_b43_deletion_job.sql`; `83-delete-account`, `84-delete-account-states`, `85-deletion-job` and `86-deletion-open-report` tests). It never completes before the seventh day after the request, and completes by the tenth (up to ten minutes later) unless a running trip, a seat under a contest, a mark still open to contest, a missing identity link while a report or suspension is open, or a failed attempt holds it. A running suspension, an open report or an open dispute can hold it only until the tenth day; a dispute is then kept without the name, and for a report still open or a suspension still running a one-way code of the identity is kept until the matter ends. What stays after it: the member's name in the frozen evidence of a report, their id in the audit, consent, arrival, trip-change and report records, a dispute without the name, and, while a suspension or an open report or for as long as a ban lasts, a one-way code of the identity (`83-delete-account.test.sql`).

The app's "Delete my account" page calls the request (component tests; not tried on a phone). The design is 08 §20.11 (deletion can always be started; what is open is settled first; some records are kept pseudonymised). The web deletion page is written but not published, and no replay of deletions after a restore is built. The store-compliance texts are drafts, not submitted; the privacy labels and the two location sentences are approved ([Annex F](annex-f-store-compliance.md)).

Decided by the project owner on Wed 23 Dec 2026 (the request and the completion follow this, with the holds above; the app shows the goodbye message): the member's seats and trips are cancelled and the member is signed out at once; a driver in the middle of a trip can finish it; a goodbye message is shown and no e-mail is sent; the deletion is done by day 10; an open dispute is kept without the name; a test-wallet balance does not block it ([decisions log](../decisions-log.md), 23 Dec). Where [design 03 §3.18](../design/03-domain-logic.md) differs (for example, a wallet balance blocks there), the newer decision applies and the design is still to be updated.

PT-PRIV-02 is partly covered in CI: after a completed deletion, a search of the app, sign-in, Storage and broadcast tables finds the planted values only in the listed places. The register names what it does not test.

## DPIA-lite

The design follows the CNIL method (08 §20.12): home inference, stalking, harassment, live location and money are the risks examined. The assessment and its sign-off by USJ's DPO are in [Annex E](annex-e-dpia-lite.md); it is not signed.
