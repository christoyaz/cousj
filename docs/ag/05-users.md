# 05 · Users

> Sources: 09 §9.2 (AG, chapter 05); 06 §9.5; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `apps/console/src/pages/users/`, `packages/i18n/en.json` (`console.users.*`), migrations `b41_*`.

**Draft status.** Member search and the member page are built. **Console sign-in has been run only on a local stack** (chapter 02), so none of the screens below has been used with a real staff account. It is written from the code. The screenshots come from a local stack with the demo data.

## Find a member

**Members** (in the menu) searches by **Name** (at least 3 characters) or by a whole **E-mail address**. It shows at most 20 results. There is no list of all members. You may search 30 times in 10 minutes, and each search is recorded.

![Members page with a search by name and one result](img/05-members-search.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## The member page

| Block        | What it shows                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity     | faculty (if the member gave it), account state, member since, last sign-in; the e-mail for admins only                                                              |
| Verified     | the date, or "No completed trip yet"                                                                                                                                |
| Attestations | age, charter version, driving attestation                                                                                                                           |
| Reports      | counts, and links to the newest reports                                                                                                                             |
| Reliability  | late cancellations, late arrivals and no-shows over a window of months                                                                                              |
| Blocks       | a count of trips the system cancelled because of blocks, never who blocked whom                                                                                     |
| Staff roles  | the roles held                                                                                                                                                      |
| Sanctions    | past steps, newest first, with the category shown to the member when there is one; a reason or moderator you may not see reads "Reason and moderator are not shown" |

The **Decide** panel on the right warns, suspends, bans or lifts (chapter 03). Opening the page is recorded.

You never see the member's places, trip list, chats or community role. Roles are changed on **Staff and roles** (chapter 09), not here.

![Page of a fictitious member, as a moderator sees it, with the Decide panel](img/05-member-page.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

**Not built yet:** editing a member, deleting an account, or making a data export on a member's behalf.
