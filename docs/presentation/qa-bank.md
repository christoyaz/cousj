# Jury questions and answers

> Sources: `docs/concept/00-brief-verbatim.md`, `docs/concept/00-brief-addendum-2026-10-07.md`, 09 §9.2 (at least 20 prepared answers). Written at: B112. Drafted Thu 24 Dec 2026, updated the same day, again Sun 27 Dec 2026 against `main` at `7718e5c9e`, and answers 6, 8, 20 and 24 again Thu 31 Dec 2026 from the runs they name.

How to read a **Proof** line: it names a test file or a dated record that asserts the answer. A test proves the code in this repository on a developer or CI machine. It does not prove behaviour on a phone, on iOS, on the staging host or with USJ's sign-in. Documents named without a date were read on 24 or 27 Dec 2026. Re-check every answer before the presentation: the project is still moving.

## Community and sign-in

### 1. Who can get in?

Only an identity from the allowed sign-in tenant, with an allowed e-mail domain, that is a member and not a guest. A look-alike domain, a guest or a foreign tenant gets no account. The check runs on the server when the account is created.

Proof: `supabase/tests/hooks/05-hook-before-user-created.test.sql` (look-alike `usj.edu`, guest, foreign tenant and missing claims refused); `tools/keycloak/hooks.int.test.ts`.
Not proven: with USJ's real directory.

### 2. Is it connected to USJ's Microsoft sign-in?

No. Today a local Keycloak server with fictitious accounts stands in for it, which the organisers' note of 7 October allows before the final version. The production plan is Microsoft Entra ID, which needs an app registration that only USJ can make.

Proof: `docs/concept/00-brief-addendum-2026-10-07.md` (7 Oct 2026); `tools/keycloak/gotrue.int.test.ts` (sign-in with the stand-in); `docs/td/07-identity-and-access.md` (Entra "never exercised").
Not proven: any USJ sign-in.

### 3. Can someone sign up with an e-mail and a password, or anonymously?

No. There is one sign-in method. E-mail sign-up, anonymous sign-in and magic links are refused.

Proof: `tools/keycloak/gotrue.int.test.ts`.
Not proven: the settings of the staging and production hosts.

### 4. How do you handle students, teachers and staff (roles)?

The app does not tell them apart: they are all members. Moderator and administrator rights are separate, checked on the server, and need a second factor. No member's role is shown to other members.

Proof: `supabase/tests/database/46-console-staff.test.sql` (member is not staff; second factor required); `tools/pentest/bopla/pt-bopla.int.test.ts` (no member role in member-facing responses).

## Security

### 5. How is one member stopped from reading another's data?

Row-level security is on for every table the project owns, the app cannot write a table directly, and each change goes through a server function that checks the caller.

Proof: `supabase/tests/rls/00-structure.test.sql` (RLS on every table); `supabase/tests/database/36-send-message.test.sql` (a stranger gets "not found"); `supabase/tests/rls/`.

### 6. Did you test it against attacks?

Partly. Mostly on our own local stack: injection, malformed input, leaked fields, sessions and rate limits. The register says which tests are complete, partial or not built. On 31 Dec 2026 a web scan of staging found no high, medium or low alert on the signed-out console (3 informational): it only listens, it sends no attacks. The same run also scanned our local stack; those results are still being looked at and are not quoted here.

Proof: `tools/pentest/inj/pt-inj.int.test.ts`, `tools/pentest/err/pt-err.int.test.ts`, `tools/pentest/sess/pt-sess.int.test.ts`, `tools/pentest/rate/pt-rate.int.test.ts`; `security/pt-coverage.yaml`; `evidence/security/b50-2026-12-26.md` (local run); `evidence/pentest/2026-12-26/pt-rate-05.md` (one rate check on staging); `web-scan.yml` run 53035910133 (31 Dec 2026, ZAP baseline of the staging console).
Not proven: no external penetration test, no signed-in web scan of staging, no scan of a release build of the app (`evidence/security/mobsf-android-2026-12-25.md` scans a debug-signed build).

### 7. Does it follow the OWASP Top 10?

The security dossier maps it, with the gaps it knows. It is our own assessment.

Proof: `docs/sd/02-standards-and-levels.md` (draft, 2026); the tests of answer 6.
Not proven: no external assessment or certification.

### 8. Are communications encrypted?

The staging service answers over HTTPS, and the staging and production app configurations allow no clear-text traffic. On 31 Dec 2026 a TLS scan graded the staging console, API, sign-in and tiles hosts A+, with no finding rated high or critical (lower ratings are not counted).

Proof: `tools/checks/cleartext-guard.test.ts`; `uptime-probe.yml` run 51488011341 (24 Dec 2026), which requests `https://`; `web-scan.yml` run 53035910133 (31 Dec 2026, testssl).
Not proven: anything about production, which does not exist.

### 9. Is it compatible with USJ's WAF?

We cannot say. We ran a standard open-source WAF with the OWASP rule set on a developer machine and in a weekly CI lane, in detection mode with separate blocking-mode tests, on our own stack only, and prepared a configuration sheet for the university's IT service (STI). STI's own WAF has never seen CoUSJ.

Proof: `tools/waf/lane.int.test.ts` (normal calls pass, an injection is blocked); `docs/sd/annex-i-waf-integration-summary.md` (checked 2026).
Not proven: any run against staging or USJ's WAF.

### 10. Is there a record of what staff do?

Yes: an audit log that cannot be updated or deleted through normal roles, chained so that an edited row is detected. Opening a reported conversation needs a reason and is logged.

Not proven: every kind of deletion being detected; the open item is in `docs/sd/known-issues.md`.

Proof: `supabase/tests/database/02-audit-log.test.sql`; `supabase/tests/database/81-report-conversation.test.sql`.

## Privacy and location

### 11. What personal data do you keep?

What the features need, listed column by column in an inventory that a check compares with the database. There is no column for a phone number, a birth date, gender or health.

Proof: `docs/sd/06-personal-data-protection.md` (2026); `tools/security/inventory-check.test.ts`; `docs/data-inventory.yaml`.
Not proven: USJ's data protection officer has not reviewed it; no approval is recorded.

### 12. Do you track where people are?

Only the driver, only during a trip, after consent, and only for the booked passengers. The live-sharing table has no column for a position. There is no background location.

Proof: `supabase/tests/database/48-live-sessions.test.sql` (no coordinate column; booked passenger reads, others do not); `19-publish-trip.test.sql` (no consent, no publish); `tools/checks/native-guard.test.ts` (background location refused).
Not proven: the permission prompts and live sharing on a real phone or iPhone.

### 13. Do passengers see the driver's phone number?

The app never asks for a number. Members talk in the app's chat, which tips them that no number is needed if they type one.

Proof: `apps/mobile/src/features/chat/__tests__/ConversationScreen.test.tsx`; `tools/pentest/bopla/pt-bopla.int.test.ts` (no phone in responses).
Not proven: nothing stops a member from typing a number. The chat is not end-to-end encrypted: staff can read a reported conversation.

### 14. Does it respect Lebanon's Law 81?

It is designed against it, with gaps we state: data export works; account deletion is built on the server (between the seventh and the tenth day after the request, with stated holds), with its app screen and no served web page yet; the privacy notice and the declaration are not final.

Proof: `docs/sd/06-personal-data-protection.md` (the article table, 2026); `supabase/tests/database/52-export-account.test.sql`, `80-account-deletion-request.test.sql`, `85-deletion-job.test.sql`.
Not proven: no legal review.

### 15. How long do you keep messages and trips?

Chats are deleted after 30 days unless an open report or contest holds them. Old trip history is stripped after 12 months.

Proof: `supabase/tests/database/81-retention-chat.test.sql`, `82-retention-history.test.sql`; `docs/sd/06-personal-data-protection.md` (the 30 days).
Audit log rows are removed after 12 months, money actions and the newest row excepted (`supabase/tests/database/99-audit-checkpoint.test.sql`).
Not proven: the jobs have not been watched over real time.

### 16. Is any real data used?

No. Personas, plates and e-mail domains are fictitious.

Proof: `docs/concept/00-brief-verbatim.md` (23 Sep 2026, fictitious data required); `supabase/seed/`; `security/gitleaks.toml`.

## Safety and reliability

### 17. What about abuse?

Members can report and block. Moderators can warn and suspend, only an administrator can ban, and staff can remove a reported message.

Proof: `supabase/tests/database/39-reports.test.sql`, `40-block.test.sql`, `55-sanctions.test.sql`, `56-sanctions-suspend.test.sql`, `60-sanction-ban.test.sql`, `81-report-conversation.test.sql`.
Not proven: moderation by real staff; reporting a single trip from the app is not built (a member or one chat message can be reported).

### 18. How do you know a driver is allowed to drive?

The driver declares a valid licence and insurance, and cannot publish without it. CoUSJ does not check documents.

Proof: `supabase/tests/database/14-first-run.test.sql`, `19-publish-trip.test.sql`.

### 19. What happens without a network?

The app says it is offline and shows what it last loaded. A card for the next ride offline is built and switched off. Trip-day arrival taps are queued and sent when the network returns.

Proof: `apps/mobile/src/features/connection/__tests__/offline-screens.test.tsx`; `apps/mobile/src/features/trip/__tests__/tap-queue.test.ts`.
Not proven: on a real phone with a weak network. Searching and booking need a connection.

### 20. Do notifications work?

Against a fake push server, retried sends arrive exactly once; if the push service's reply is lost, a notification can arrive twice. Lock-screen texts are fixed sentences with no names or places; a trip line adds only the day and time.

Proof: `tools/push/dispatch.int.test.ts`; `supabase/functions/_shared/push-lock-screen.test.ts`.
The student reported on 31 Dec 2026 that a push notification was tried on a real Android phone on 30 Dec; a GitHub Actions run shows the test push was queued on staging (`push-test` run 52735649668), not that it was sent or what the phone showed.
Not proven: by any filed record, delivery to a real phone; no iOS push.

## Scale, cost and code

### 21. Will it scale to the whole university?

The design assumes 15,000 accounts and 3,000 daily users and names the next steps for each part. These are estimates.

Proof: `docs/td/14-scalability-operations-backups.md` (23 Dec 2026, which says so); `evidence/load/2026-12-24-staging-reads.md` (reads only, 20 invented members; the 300 ms search p95 target was missed on all three runs of 24 Dec).
Not proven: capacity; no morning-peak load test on staging; one on a local machine (`evidence/load/2026-12-23-local-run.md`) says nothing about the host's capacity.

### 22. What does it cost?

The software and libraries are free. Staging runs on a cloud free-trial machine with nothing billed. Production hosting would be USJ's choice and cost. Publishing on iPhone needs the Apple Developer Program (US$99 a year, or waived for eligible institutions), and Google Play asks US$25 once.

Proof: `docs/adr/0017-staging-host-and-stack.md` (trial credit, $0 billed, ends 28 Feb 2027); `docs/td/15-dependencies-licences-costs.md` (cost table, draft 2026).
Not proven: a production cost figure.

### 23. Is it open source?

Yes, Apache 2.0. A check refuses dependencies with licences off the list and keeps GPL-family code out of the app and console. PostgreSQL is the database, as recommended.

Proof: `LICENSE`; `tools/checks/licences.test.ts`; `docs/concept/00-brief-addendum-2026-10-07.md` (7 Oct 2026).

### 24. Does it work on Android and iOS?

One codebase targets both. On an Android emulator, against the local stack, every flow tagged core passed in one run on 27 Dec 2026, and again on 31 Dec on Android 14 (API 34) at normal text size (35 of 35). A later run the same day on Android 11 with text at 200 % failed. A staging build for phones was sent to the build service on 28 Dec (its result is not recorded here); no run of the flows on a phone is recorded. The student reported that sign-in to the test server and a push notification were tried on a real Android phone on 30 Dec; no record of the sign-in or of what the phone showed is filed. On an iPhone simulator against staging each of the four signed-in flows has passed, not all in one run; there is no iOS video and no run on a real iPhone.

Proof: `android-e2e.yml` run 52112021596 (the `core` suite, API 34) and run 53008821957 (31 Dec 2026, commit `4467581c9`: the `core` suite in two parallel jobs, 17 and 18 flows passed, API 34 emulator, local stack); `eas-android-build.yml` run 52362491817 (staging); issue 74 (the iPhone simulator runs); `docs/gates/G-Q.md`, line 1.
Not proven: the flows on any phone; the whole set on iOS; the core flows on Android 11 with text at 200 % (run 53022163681, 31 Dec, failed: 8 passed, 23 failed, 4 not run).

### 25. Are several campuses and repeating trips supported?

Yes for campuses: they are a table, opened or closed by configuration. A driver can publish a repeating trip. A passenger can ask for a seat every week (not yet tried on a phone), and there are no campus-to-campus trips.

Proof: `supabase/tests/database/19-publish-trip.test.sql` (closed and unknown campuses refused), `78-admin-upsert-campus.test.sql`, `55-publish-repeat.test.sql`.

## Hand-over, AI and limits

### 26. Can USJ take it over?

The full source and drafts of the technical, installation, deployment, administration and user guides are in the repository. The hand-over plan is a draft, with dates and contacts still blank.

Proof: `docs/concept/00-brief-verbatim.md` (4 to 6 weeks of support, 23 Sep 2026); `docs/README.md`; `docs/handover/handover-plan.md` (draft).
Not proven: nobody else has installed or deployed it from the guides.

### 27. Did you use AI?

Yes, heavily, and it is disclosed. One student built it with Claude Code as the AI pair, which wrote design, code, tests and documents; other AI reviewers checked changes. The student makes the decisions that bind, such as accounts, money, legal texts and releases.

Proof: `docs/AI-USAGE.md` (dated session log).

### 28. What is not built?

Not built: USJ sign-in, photo screens, instant booking, live traffic, and a full run or a video on iOS. Built but switched off: car details, ratings, the emergency screen, part of cost sharing and impact, a test wallet with pretend money, and several comforts. No money moves in this version.

The app's 6 MB size target is also missed; it stays a warning.

Proof: `docs/td/17-limitations-and-roadmap.md`, `docs/td/11-extras.md` (drafts, 2026); `docs/decisions-log.md` and `CHANGELOG.md`, which are newer than those two drafts where they differ; `security/pt-coverage.yaml`; `docs/td/10-mobile-app-and-console.md` (the student, 24 Dec 2026); `tools/checks/bundle-budget.test.ts`.

### 29. Is it in production?

No. There is a staging deployment only.

Proof: `deploy-staging.yml` run 51973980493 (commit `3e77e3898`, success); `docs/td/03-environments-and-configuration.md`.
Not proven: a production deployment, a restore on the real host, USJ's security validation, which the brief reserves before production.
