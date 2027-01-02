# 06 · Campuses, places and the calendar

> Sources: 09 §9.2 (AG, chapter 06); 06 §9.7–§9.8; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Thu 24 Dec 2026: `apps/console/src/router.tsx`, migrations `c07_*`, `b23_holidays`, `b23_reference_rows`; the calendar on Fri 25 Dec 2026 (`apps/console/src/pages/calendar`, `b44_admin_holidays`).

**Draft status. The console lists and edits campuses, their gates and the calendar; no run on a host is recorded.** The steps for holidays and closures are in [RB-CALENDAR](../runbooks/calendar.md). You can also see the **Campuses this week** table on the Overview.

## The campus list

The page at `/campuses` (**Campuses** in the menu) lists every campus, closed ones included: code, names, open or closed, trips in the next 7 days, active repeating trips, open passenger requests, open gates, and whether the area is an outline or a fallback circle. It shows counts only. Each campus code opens the campus's page, where an administrator changes, opens or closes it, with a reason; **Add campus** creates one, closed at first. A move of more than 500 m also needs the typed word MOVE. A moderator only reads. A campus's form also shows a read-only map preview of its point and outline (only where the map settings point to CoUSJ's own tiles; otherwise it says the preview is not available). Like every console page it needs a staff sign-in (chapter 02).

![Campus list with counts and states](img/06-campuses.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## The calendar

The page at `/calendar` lists the holidays and campus closures of the academic year from 1 September, by month, for every campus or for one. A moderator reads; an administrator adds, edits and deletes dates that are not past.

1. **Add a date**, or edit one: name, kind (public, USJ or closure), campus or all, confirmed or not, an https source and a note. The date and campus of an existing row cannot change.
2. The console first counts the trips of that day, then asks for a reason. A new date acts on the trips of that day and campus that have not left: a trip nobody booked is cancelled; a booked one gets its driver a notice, or is cancelled too when **cancel booked trips** is ticked (then type CANCEL DAY). The box starts ticked for a new closure. A public or USJ day leaves alone the repeating trips of a driver who drives on holidays.
3. **Delete** a date, with a reason: repeating trips can be made on it again. Cancelled trips are not restored.

![Calendar of holidays and closures by month](img/06-calendar.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## What exists in the database

- The 9 campuses and the 2026-27 holiday calendar are loaded by a migration (`b23_reference_rows`).
- Server functions for campuses and places exist: reading for moderators; creating, changing, opening and closing for admins, each with a reason and an audit record. The console has the campus screens, and each campus's page has a **Gates and pickup points** tab: an administrator adds, edits, closes and opens a gate, each with a reason (within 1,000 m of the campus point; a gate is never deleted); a moderator only reads. **Not built yet:** screens for other places.
- A new campus is created closed.
- The server refuses to close the last open campus, or a campus that still has future trips, repeating trips or open passenger requests.
- Campus gates are places of the kind `campus_gate`. A migration (`b15_reference_places`) loads 51 common spots, public places, on every host; no campus gate is among them.

## Not built yet

- The pages for places other than campus gates.

Opening or closing a campus is meant to be configuration only, with no code: a campus entry, its gates and its holidays.
