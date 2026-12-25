# b43-delete-routes

B43 part 5e, part 4 of 4 of the delete screen, stacked on `b43-delete-pages`: the routes that make M61 reachable. `DeleteAccountRoute` reads what still runs
(`useDeletionBlockers`), runs the flow and shows the different-account page; `GoodbyeRoute` reads the due date; the two `src/app` files only re-export them
(`(account)/privacy/delete`, `auth/goodbye`, the second unguarded in `boot-href.ts`, since the member is already signed out). `seat_appeared` is said in plain words
("One of your rides just changed, so nothing was deleted"). A member who signs in again before the deletion is done is not served by this page; the boot gate's
"deletion scheduled" page is a later part. No server call is new, so nothing joins the PT-BOPLA-03 sweep.

This part turns the feature on, so it lands only after the three things the texts promise: the 12-month removal of consent records, the removal of a report 12 months after
it is closed (`b43-retention-records`), and the saved home point (796). Accepted lows: a member who leaves the different-account page by hardware back or an unfinished
onboarding stays signed in as the other account with nothing deleted; a member with a deletion already scheduled sees the ordinary form until the boot gate's page; the goodbye route is unguarded; the Delete button ignores a press while a request runs.

Red outputs: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-route.txt`.

The ports ask only for the account whose e-mail the page shows (`deleteAccountDeps(shown)`, the profile's id, one set per shown account): the Opus critique of this part found that a pin made at the first press let a reopened page delete another account (a step-up of the first visit landing as B while the second visit showed A's e-mail; reproduced with the real ports). Now every request needs the session's user to equal the shown profile id, and a step-up that starts with another account signed in opens no browser. Tests first: `part-7/red-delete-shown-account.txt` (ports) and the route test that the ports get the profile id. The goodbye route test follows the goodbye line's new wording (part 3). Left for a device run: Done before the boot gate has re-run may meet the old signed-in state for a moment (read from the code, not run), and the Android Keycloak logout link is not covered by a test.

After part 3 landed (PR 938), the critique's test-wording low was fixed here: `DeleteAccountScreen.test.tsx` now holds the whole of the four student-approved sentences word for word (a changed sentence turns it red), and the route test's stale title was renamed.

## CHANGELOG

### Added

- B43: the Delete my account row of the privacy centre (and of the restricted page) now opens a page, with the goodbye page after a scheduled deletion.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet built M61's routes and goodbye route (test first); Opus critique on the whole stack. |

## decisions-log

| Date            | Id  | Decision                                                                                         | Recorded in full             |
| --------------- | --- | ------------------------------------------------------------------------------------------------ | ---------------------------- |
| Thu 24 Dec 2026 | B43 | The goodbye page is unguarded in the boot gate (the member is already signed out when it opens). | docs/design/05-mobile-app.md |
