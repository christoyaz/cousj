# 08 · The extras' pages

> Sources: 09 §9.2 (AG, chapter 08); 06 §9.12–§9.17; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Fri 1 Jan 2027: `apps/console/src/router.tsx`, `components/Shell.tsx`, `pages/pricing`, `pages/car-reviews`, `pages/stats`, `pages/wallet`, `pages/search-flags`, `security/rpc-matrix.yaml` and the functions they call.

**Draft status.** The pages below are built. **Console sign-in has been run only on a local stack** (chapter 02), so none of them has been used with a real staff account; they are written from the code. Every call needs a staff role and the second factor, and the server checks every rule again.

| Page (menu name)      | Who                | Switch (`features.*`, off unless an admin turns it on)                           |
| --------------------- | ------------------ | -------------------------------------------------------------------------------- |
| **Fuel and rates**    | admins             | the page is always there; cost sharing itself is `features.pricing`              |
| **Car review**        | moderators, admins | `features.vehicles`: the menu entry shows only while it is on                    |
| **Stats**             | moderators, admins | `features.admin_stats`: the menu entry shows only while it is on                 |
| **Wallet**            | admins             | the page is always there; `features.wallet` cannot be turned on from the console |
| **Unusual searching** | moderators, admins | none: it is part of the core                                                     |

The switches are on **App settings** (chapter 07). Wallet disputes, blocked releases and a ledger explorer (design 06 §9.15 to §9.17) are **not built**.

## Fuel and rates

`/pricing` has four tabs. Every write asks for a reason of 10 to 500 characters.

- **Fuel.** The price in use per grade, how the scheduled read of the price page is doing (up to date, held for review, last fetch failed, older than 7 days) and the past weeks. A table in which any grade moves by more than 20 % against the price in force is **held**: **Approve** it so that new cost shares use it, or **Reject** it so that the price in use stays. A table that fails another check is refused automatically, and the price in use stays. Seats already accepted keep what they were shown. **Enter a fuel price by hand** takes the grade, date, amount per 20 L and the https address of the page; it is approved at once.
- **Electricity.** One price per kWh for each month and altitude band, typed with its source. A new entry for the same period replaces the old one.
- **Exchange rate.** Lebanese pounds for 1 US dollar, with the date it applies from and its source.
- **Cost-share rules.** Edit the values and **Publish a new version**: it is in force at once, and seats already accepted keep their amount. If someone else published first, yours is refused: load their version and redo your change. **Try the rules on a sample trip** works out a share from what is typed, saved or not, without holidays or the rush-hour region.

Fuel approvals, rejections and hand entries, electricity prices, exchange rates and rule versions are recorded in the audit log.

![Fuel tab with the price in use and the entry form](img/08-fuel-and-rates.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as an admin._

![Cost-share rules tab](img/08-cost-share-rules.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as an admin._

## Car review

`/car-reviews` lists the cars of drivers who did not find their model and picked a category, oldest first, at most 100. No plate is shown. Check that the category is believable, then choose **Approve**, **Lower to** a category that uses less fuel, or **Reject**, with a reason. The driver is told that the car was reviewed, and the decision is recorded. Your own car is not listed, and a moderator does not see another staff member's car. If the car changed or was decided meanwhile, the list is read again.

## Stats

`/stats` shows totals only, no name, e-mail or place: members, trips, seats, seat requests, reliability events, sanctions, reports and a table by campus, for the last 7 or 30 days, since 1 September, or between two dates (at most 366 days). Small counts in some breakdowns and in the campus table show as **< 5** or **Hidden** so that nobody can be singled out, and reports you are a party to are not counted. While `features.impact` is on, the page also shows USJ's published Impact totals of the semester. Reading the page is not recorded.

![Stats page with totals for the last 7 days, switched on in the local demo](img/08-stats.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as an admin._

## Wallet

`/wallet` shows **TEST MODE: pretend money. No real money moves.** and whether paid rides are on. Its one action is **Turn paid rides off**: a reason, the words `PAID RIDES OFF` typed, and a recent sign-in (less than 10 minutes old by default). Every held share goes back to its passenger, who is told, and bookings stay with no money held. It is recorded. The page cannot turn paid rides on.

**Known fault, found on 1 Jan 2027:** the page asks for the setting under the wrong group, so it shows an error where it should say whether paid rides are on. The off button still shows.

## Unusual searching

`/search-flags` lists, for **Today**, **Yesterday** or **Two days ago**, the members whose trip and pin searches in that day passed `limits.search_flag_per_day` (150 unless changed on **App settings**), most first, at most 50 rows with the total. It shows counts only: no search text, place or position. You are left out of your own list. Each read is recorded. The page has no action: to look further, open the member (chapter 05).

![Unusual searching page with no member listed](img/08-unusual-searching.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._
