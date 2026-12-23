# 06 · Campuses, places and the calendar

> Sources: 09 §9.2 (AG, chapter 06); 06 §9.7–§9.8; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `apps/console/src/router.tsx`, migrations `c07_*`, `b23_holidays`, `b23_reference_rows`.

**Draft status. The console has no campus, place or calendar page yet.** The only thing you see is the **Campuses this week** table on the Overview and its campus filter.

## What exists in the database

- The 9 campuses and the 2026-27 holiday calendar are loaded by a migration (`b23_reference_rows`).
- Server functions for campuses and places exist: reading for moderators; creating, changing, opening and closing for admins, each with a reason and an audit record. **Not built yet:** the screens that call them.
- A new campus is created closed.
- The server refuses to close the last open campus, or a campus that still has future trips, repeating trips or open passenger requests.
- Campus gates are places of the kind `campus_gate`. No places are loaded by default.

## Not built yet

- The pages for campuses, gates and places.
- Adding, changing or deleting a holiday or closure: there is no function and no page. A change today needs a database migration.

Opening or closing a campus is meant to be configuration only, with no code: a campus entry, its gates and its holidays.
