# 04 · Contests

> Sources: 09 §9.2 (AG, chapter 04); 06 §9.4; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `apps/console/src/pages/contests/`, `packages/i18n/en.json` (`console.contests.*`), migrations `b42_*` and `b38c_late_decision`.

**Draft status.** The queue, the contest page and the decision are built. **Console sign-in has been run only on a local stack** (chapter 02), so none of the screens below has been used with a real staff account. It is written from the code. The screenshots come from a local stack with the demo data.

A contest is a member disputing a mark, for example "the passenger did not come". By default a member has 24 hours to open one (`contest.window`).

## The queue

**Contests** lists them oldest first. Filter by Subject, Status (**Open** by default) and Decision. A contest is **Overdue** after 120 hours (5 calendar days).

![Contests queue with one open contest](img/04-contests-queue.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator._

## The contest page

It shows the reason given, the **Timeline** of the trip, short evidence labels (accuracy and distance ranges; no coordinates are shown), both members' contest **History** over 12 months and other contests on the same booking. Opening it is recorded.

![An open passenger no-show contest with its history, timeline and decision panel](img/04-contest-detail.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as a moderator. The demo data shortens the contest window to 3 minutes; the default is 24 hours._

## Decide

Choose a **Decision**, the booking's end state if asked, and write your reason.

| Subject                    | Decisions                                            | The booking ends as                                                                   |
| -------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Passenger no-show          | Mark stands / Mark voided                            | stands: Passenger no-show; voided: Completed or Cancelled by the system (your choice) |
| Driver no-show             | Mark stands / Mark voided                            | stands: Driver no-show; voided: your choice                                           |
| Interrupted trip           | Mark stands / Mark voided                            | your choice                                                                           |
| Late arrival               | Mark stands / Mark voided                            | no booking state                                                                      |
| Conflicting no-show claims | Passenger absent / Driver absent / Both marks voided | Passenger no-show, Driver no-show, or your choice                                     |

- Both members are told the outcome, never your reason. For a late arrival only the driver is told.
- **A decision is final.** There is no reopen for contests.
- You cannot decide a contest you are a party to.
- Payment contests and money outcomes are **Not built yet**: the test wallet is switched off and the contest page shows no money.
