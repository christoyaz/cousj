# 13 · Moderation and people safety

> Sources: 08 §24 (chapter 13); 08 §9, §12, §13. Written at: B51 (core), the extras' parts at their mini-gates, B106 (complete).
>
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

This chapter covers what a member can do about another member, what staff can do, and what is kept. Design: [08 §9, §12, §13](../design/08-security-privacy.md) and [06 §9](../design/06-admin-console.md).

## Status in brief

| Area                                                 | State on `main`                                                                                                                                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Report, block, charter, chat term filter             | Built (database and app)                                                                                                                                                                                    |
| Staff report queue, triage, warn, suspend, ban, lift | Built (database and console pages). The console has sign-in, callback, no-access and MFA pages (component tests); a sign-in from a browser runs on a local stack and in CI (B19, `apps/console/e2e-stack/`) |
| Contests (no-show and late-arrival marks)            | Built                                                                                                                                                                                                       |
| Ratings (X4)                                         | Built, switched off (`features.ratings`); not run on a phone                                                                                                                                                |
| Urgence screen (X5)                                  | Built, switched off (`features.urgence`); not run on a phone                                                                                                                                                |
| Escalation to USJ's harassment procedure             | **Not built** and not written; an in-console "escalate" only moves a report to administrators                                                                                                               |
| Retention of reports, sanctions and chats            | Chats: built (30 days after the trip unless held). Closed reports and ended sanctions: built, 12 months (B43)                                                                                               |

None of this has a device or staging run recorded here; the proofs are database, component and console tests.

## Reports

- A member files a report on a member, a trip or a message (`create_report`, `supabase/migrations/20261216200000_b39_reports.sql`). Limit: `limits.reports_per_day`, 10 by default. An identical open report returns the existing one.
- Who may report: an onboarded member who is active or suspended. A block does not stop a report.
- **Evidence snapshot.** The server builds it; the client sends no evidence. It cannot be changed afterwards (a trigger refuses, for every role). Conversation text is included only with the reporter's agreement, except the reported message itself: up to 10 messages each side of a reported message, or the last 50 of the thread.
- A report that names a conversation puts it on legal hold.
- The reporter reads the report's status fields only. The reported member reads nothing, and no notice names the reporter.
- Tests: `supabase/tests/database/39-reports*.test.sql`.

## Blocks

`block_user` hides the pair from each other and, in the same transaction, closes their threads, cancels their pending requests and ends their shared future bookings with a neutral notice (`supabase/migrations/20261216220000_b39_block.sql`; `40-block.test.sql`). Limit: 50 a day. Unblocking restores nothing.

## Chat term filter

`send_message` refuses a typed message that holds a listed term (`supabase/migrations/20261216020000_b35_community_rules.sql`; `38-community-rules.test.sql`). The list, `moderation.denylist`, **ships empty**: until staff fill it, the filter blocks nothing. It is a word list, not content analysis.

## Staff actions

- Roles are `moderator` and `admin`. Every staff function starts with `private.require_staff`: a live role in good standing, MFA (`aal2`) unless the database setting `app.staff_mfa_required` is `off`, and a sign-in at the identity provider under 8 hours old (`supabase/migrations/20261217200000_b19_require_staff_sso.sql`).
- Triage: assign, dismiss, escalate, reopen. Opening a report writes a `report.view` audit row. A party to a report cannot see or act on it. A moderator cannot take or dismiss a report about a staff member.
- Sanctions: warn, suspend 7 or 30 days, ban; lift. Always a person's decision with a reason, audited. Ban and ban lift need an administrator with a sign-in under 10 minutes old. A staff member cannot sanction themself, a member they recently reported or shared a ride with, and only an administrator sanctions staff.
- A suspension cancels the member's trips and seats that start before it ends, withdraws their pending requests and pins, pauses their repeating trips and ends live sharing. A job returns the account to active when it ends. A ban does the same with no end and removes staff roles.
- The member is told the action, never the reporter. A sanction does not remove the "Verified" mark.
- Tests: `supabase/tests/database/` files for B40 and `apps/console/src/pages/sanctions/*.test.tsx`.

**Limits of the ban, as built:**

- The database functions check the account status (searching, publishing, requesting a seat and sending a message refuse a suspended or banned account by its status; some calls stay open to it, such as asking for one's own data export (`security/rpc-matrix.yaml` says which, function by function)), and a suspension or a ban ends the member's sessions (an access token already issued lives up to an hour, 3600 s; 08 §5.8).
- A keyed hash of the banned identity is stored (`private.banned_subjects`; key in Supabase Vault; no key, no ban). The sign-up hook refuses that identity a new account, and the token hook checks again before first provisioning (rule B8; `supabase/tests/hooks/`, `tools/keycloak/hooks.int.test.ts`).
- Staff can read the conversation attached to a report (`admin_get_report_conversation`: the newest 500 messages, with a reason, at most 20 calls an hour, never by a party to the report, audited as `report.conversation_view`) and remove one member message of it (`admin_remove_message`: the report must be in review, or escalated for an administrator; only an administrator when the reported member or the author is staff; with a reason, audited). A removed message is hidden from both members in the app; its text stays in its author's own data export, and readable by staff, until the conversation is deleted (`supabase/migrations/20261222630000_b40_report_conversation.sql`; `81-report-conversation.test.sql`). The console's report page calls both (`apps/console/src/pages/reports/ReportConversation.tsx`). There is no function to remove a photo.
- Appeals go to `support.contact_email`, which is **empty by default** and must be set before real use.

## Contests and marks

- A marked member can contest a no-show mark, and a driver a late-arrival mark, within `contest.window` (24 h), once per mark, with a reason from a fixed list and a note of at most 500 characters (`open_contest`). There is no separate weekly limit on contests, which 08 §14 plans.
- The member who opened a contest can withdraw it from the trip's wrap-up while it is open (`withdraw_contest`; `features/trip/useWithdrawContest.ts`, `WrapUpWithdraw.test.tsx`).
- Evidence is server-side: timestamps and coarse distance and accuracy buckets. No coordinate is stored in an arrival event (a database check refuses one).
- A moderator or administrator who is not a party decides, with a reason, audited as `dispute.resolve`; the parties are told. No money is involved.
- A contest on a booking holds that booking's conversation; the hold ends with the contest unless a report also names it.

## People safety outside the console

- With the extras off, the app has a help page with a support contact and shows no emergency feature (the Emergency screen below is built and switched off). It makes no promise of a response to an emergency.
- Serious cases (threats, harassment as a possible offence) belong to USJ's own procedure, outside the app. That procedure, the moderators' names and the response times are for USJ to set.

Closed reports and their evidence, and ended sanctions, are deleted after 12 months by the nightly job (`90-retention-reports.test.sql`); an open report, open contest or held chat keeps what it needs.

## Emergency screen (X5, switched off)

Behind `features.urgence`. Design: 05 M50, 08 §23 row X5. Not run on a phone or iOS.

- **Calls.** Police 112, Red Cross 140, Civil Defence 125, from the setting `urgence.numbers`. A trigger keeps 112 first, at most 8 numbers, each with an https source and a "checked on" date, and refuses deleting or renaming the row (`supabase/migrations/20261225347000_b79_urgence.sql`; `87-urgence.test.sql`). A tap hands a `tel:` link to the dialler; the app dials nothing.
- **Share trip details.** `get_trip_share_card` answers the driver, or a passenger with a confirmed or boarded seat, of a scheduled, boarding or running trip; never across a block. A passenger's text names the driver, a driver's lists the passengers' full names; both give place labels, times and a short reference, and with `features.vehicles` on the car and plate. No coordinate and no link. The member sends it through the phone's share sheet to whoever they choose; CoUSJ sends nothing and cannot recall it.
- **On the phone.** The card is held in memory only and dropped at sign-out or when the server refuses it; the flag and numbers are kept so the screen opens without a network (`apps/mobile/src/features/emergency/`, component tests in its `__tests__/`).
- **No monitoring.** The screen says "CoUSJ does not monitor trips. In danger, call 112." Nothing on it files a report or tells staff.

## Ratings (X4, switched off)

Behind `features.ratings`. Design: 08 §13.5 and §23 row X4. Not run on a phone.

- Only the driver and the passenger of a completed seat, once each, within `ratings.window` (7 days), and not across a block (`84-ratings.test.sql`).
- Double-blind: the rated member can read a rating only once both have rated; a one-sided rating stays hidden. By design (02 §6.9.1), once revealed the rated member may read that row, the rater included; no app screen shows it. Whether a rated member should read only totals is under review, to be settled before the flag goes on.
- Stars and fixed positive tags only, no free text. After 1 or 2 stars the app offers a report, which follows the Reports section above with the source `rating`.
- Others see an average only from 3 revealed ratings, moving by at least three at a time (`96-card-ratings.test.sql`), and counts of late cancellations, no-shows and late arrivals over 12 months. Two of a group of three may come from one person.
- Nothing is automatic: no rating or count blocks, hides or sanctions anyone. Staff see a member's average, count and tags on the member page, not single ratings (`88-console-ratings.test.sql`).

TODO(docs): the harassment escalation path to USJ's procedure and moderator service levels (with STI).
