# 03 · Reports and moderation

> Sources: 09 §9.2 (AG, chapter 03); 06 §9.3; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026, and the safety cancel, deleted-member and kept-photo sections on Fri 1 Jan 2027: `apps/console/src/pages/reports/`, `pages/sanctions/`, `packages/i18n/en.json` (`console.reports.*`, `console.sanctions.*`), migrations `b40_*` and `b46_admin_overview`.

**Draft status.** The queue, the report page and the sanctions are built. **Console sign-in has been run only on a local stack** (chapter 02), so none of the screens below has been used with a real staff account. It is written from the code. The screenshots come from a local stack with the demo data.

**If someone is in danger, the console is not the tool.** A new report puts a notice in the app inbox of each moderator and administrator who is no party to it (only administrators for a report about a staff member), with at most one push every ten minutes. Nobody watches around the clock. Use the emergency services and USJ's own procedure. That escalation path is not written yet (open question OQ-EB-21).

## Find your work

The **Overview** page lists under **Needs you** the reports that are overdue (not yet taken after 48 hours), unassigned, assigned to you or escalated, and the contests. Each row opens its list.

**Reports** shows Filed, Category, Source, Reported member, Reporter, Open on this member, Assignee and Status. You can filter by Status, Escalation, Category, Source and Assigned to.

![Console Overview with the Needs you list and the Campuses this week table](img/03-overview.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

![Reports queue filtered to open reports that nobody has taken, with one report](img/03-reports-queue.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## Handle a report

1. Open it. You see the reporter's text, the **Evidence snapshot** taken when it was filed (the trip, stops and captured messages), the history of the reported member, related reports and the **Audit trail**. Opening it is recorded.
2. Press **Take**. The status goes from Open to In review. **Release** undoes this.
3. Decide, with a reason:

| Action                         | When                              | Result                                                              |
| ------------------------------ | --------------------------------- | ------------------------------------------------------------------- |
| **Dismiss**                    | in review; escalated: admin only  | Dismissed. The reporter is told it was reviewed, without the reason |
| **Escalate to an admin**       | in review                         | only an admin decides it afterwards                                 |
| **Reopen**                     | actioned or dismissed; admin only | back in review, or escalated if it had been                         |
| **Warn or suspend the member** | in review; escalated: admin only  | the report closes as Actioned and the reporter is told              |

For a report with a conversation, **View full conversation** shows it (the newest 500 messages) after you give a reason; the read is recorded. While the report is in review (escalated: admin only), **Remove message**, in that conversation and on the messages captured with the report, hides one member message, with a reason: both members stop seeing it, its author is told and staff can still read it. A staff member's message, or a report about a staff member, needs an admin. You cannot do either on a report you are a party to.

![A report in review with its evidence snapshot, history, audit trail and decision panels](img/03-report-detail.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## Sanctions

The page suggests a next step; you may choose any step, with your reason. Before you confirm, it shows **What this step does** (trips and bookings cancelled, passengers affected, repeating trips paused, reports closed). You may add a message to the member; they never see your reason. For a suspension or a ban you must also pick **Reason shown to the member** (unsafe driving, harassment, false information, repeated no-shows, or other); the member's restricted page shows that category.

| Step                                 | Who                  | Effect                                                                                                                                                                            |
| ------------------------------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Warn this member**                 | moderator            | restricts nothing; the member is told                                                                                                                                             |
| **Suspend for 7 days** / **30 days** | moderator            | cancels their trips and seats that leave before the end date; ends by itself                                                                                                      |
| **Ban this member** (type `BAN`)     | admin, fresh sign-in | no end; every ride function refused (the member can still sign in, sees **Account closed** and can download their data), future trips and bookings cancelled, staff roles removed |

A suspension or a ban also ends the member's sessions, so they have to sign in again.

**Lift this suspension** (moderator) or **Lift this ban** (admin) ends it. Cancelled trips and removed staff roles are not restored.

You can also act without a report: open the member (chapter 05), or open **Sanctions** in the menu (`/sanctions`).

![Dialog to confirm a warning, with a staff-only reason and an optional message to the member](img/03-warn-dialog.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## Cancel a trip for safety

For a report that names a trip, while it is in review (escalated: admin only), **Cancel trip for safety** is under the decision panels. It does not decide the report: do that too.

1. Choose **This trip only**, or **Its whole series** for a repeating trip (every coming trip is cancelled and the series ends).
2. Press the button, give a reason, and add a message if you want one (up to 300 characters; the driver, passengers and requesters all receive it).

Everyone on the trip is told, and nobody gets a late mark. The console then shows how many trips, seats and pending requests were cancelled. It works only on a trip that is scheduled or boarding: one under way or finished is refused (a series that is still active can still be ended). You cannot cancel a trip you drive or ride, nor act if you recently reported or rode with the driver, or filed a report about the trip. A staff member's trip is an admin's. It is recorded.

## A report about a deleted member

If the reported member deleted their account, the page shows **Deleted member** and the decision applies to the identity kept for the report. Take the report first (an escalated one is an admin's).

- Choose **Warning**, **Suspend for 7 days** or **30 days**, then **Record this decision** with a reason. The report closes as Actioned.
- **Ban this person** is an admin's and needs a sign-in less than 10 minutes old; you type `BAN`. A suspension or a ban stops this person from signing up again while it lasts.
- If another decision already bans this person, the server refuses a suspension: record a warning instead.
- An admin can **Lift the ban** decided on the report, after a fresh sign-in. The page says if another decision still bans them.

## A photo kept with a report

This needs profile photos (`features.photos`), which cannot be turned on from the console yet, so today no report shows it. With it on, and while the report is not closed, **Show photo** shows the photo as the report kept it; each look is recorded. **Remove photo** (in review, or escalated for an admin) asks for a reason and an optional message. It removes the member's **current** photo, which may not be the one kept, tells the member, and cannot be undone.

![Sanctions page with the member search](img/03-sanctions.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## When the server refuses you

- You are the reported member, the reporter, or on the report's trip: another person handles the report.
- To sanction a member (or lift), you must not have reported them in the last 90 days or shared a trip with them in the last 30 days or in the future (settings `moderation.involved_report_days` and `moderation.involved_ride_days`).
- A report about, or a sanction on, a staff member is an admin's.
