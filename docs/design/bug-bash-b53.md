# Bug bash (B53)

> Written Sat 26 Dec 2026, **not run yet**. The date is the student's to choose.
> Cards: [09 B53](09-engineering-workflow.md), [BUILD-STEPS B53](BUILD-STEPS.md). Scenes and personas:
> [demo script](../presentation/demo-script.md).

In the bug bash we try to break the app. B53 has two more parts with outside people:

- the **two-person session** of the card: two people (at least one not technical or PSG-like), about 20 minutes each,
  on staging with fictitious accounts, noting taps per task and hesitations (section 4);
- **hallway test 1**, on the design prototype, five people: its own kit, [hallway-test-1.md](hallway-test-1.md).

This repository is public: fictitious personas only, and no name, face or phone number of a real person.

## 1. Before you start

Do this **before each Android run** (the iOS lane has its own order, under the table): the scenes publish, book and arrive, so they cannot be played twice on one reset.

1. Staging holds the build to be tested. Write down the commit and the app version.
2. If the nightly reset is on, set `STAGING_DEMO_RESET` to `off` the evening before, and back to `on` afterwards
   ([runbook](../runbooks/demo-reset.md)).
3. Reset the demo data, then do the runbook's "Before a live demo" list, which includes the console sign-in as Lina
   Fares (DS-08 needs it, and every reset removes her two-step factor). Start 10 to 15 minutes after the reset.
4. Two members are needed at once: Karim on one device and Maya on the other. Allow notifications on both.
5. The demo script's days: USJ is closed from 28 December to 3 January, so the first Monday that works is 4 January. A trip is offered at most 7 days ahead, so start no earlier than Tuesday
   29 December.

## 2. Bug bash

Run the live scenes DS-02 to DS-08 of the demo script, then the rough-use list on the phone.

DS-07's moving car comes from `pnpm demo:drive`, which drives an emulator only. In run 1 Karim is on the phone, so
DS-07 covers only Start trip, the pickup code and a tapped Arrived: a car that does not move is not a finding there.
Run 2 plays the whole scene with the runbook's [DS-07 drive on the emulator](../runbooks/demo-reset.md).

| Run | Devices and roles                                                        | Date | Commit | Result |
| --- | ------------------------------------------------------------------------ | ---- | ------ | ------ |
| 1   | Karim on the phone, Maya on an API 26 emulator (create one first, a Google Play image)        |      |        |        |
| 2   | Maya on the phone, Karim on the API 26 emulator                          |      |        |        |
| iOS | the cloud lane's `ios-signed-in`, `ios-ds12-actions` and `ios-ds12-sizes` |      |        |        |

Start each iOS suite on its own. For `ios-signed-in`, reset before the run; for `ios-ds12-actions`, reset about 20
minutes **after** starting it, not before (`codemagic.yaml`). `ios-ds12-actions` also has to publish between 08:30 and 16:30 or between 18:30 and 22:30 Beirut time. The iOS lane runs fixed flows, not a person, and does not cover DS-04 or DS-08. Only what its video shows counts as
seen.

Rough use, one line per try (passed, or the finding's issue number):

| Try                                                                    | Result |
| ---------------------------------------------------------------------- | ------ |
| Airplane mode on Home, on a trip page and in a chat, then back online  |        |
| Press a main button twice, fast (publish, ask, accept, send)           |        |
| System back half way through offering a ride, then come back           |        |
| During DS-07, close the app and open it again                          |        |
| Refuse the location permission, then the notification permission       |        |
| Largest system font and largest display size                           |        |
| TalkBack: offer a ride and ask for a seat without looking              |        |
| Turn the phone to landscape on every main screen                       |        |
| Pick a time late in the evening, and a date a week or more ahead       |        |
| Open an old notification about a trip that was cancelled               |        |
| Sign out, sign in as another persona: nothing of the first one remains |        |

## 3. Filing what was found

Every finding gets steps on fictitious data, the target, the commit and one severity
([09 §3.5](09-engineering-workflow.md)):

- **P0:** data exposure, access bypass, money error, crash on a core flow, data loss or a demo-blocking bug. It stops
  the line.
- **P1:** a core flow wrong or unusable for some users (small screen, font scale, older Android, landscape), or a WCAG
  AA failure on a core screen.
- **P2:** degraded but workable, or cosmetic on a core screen.
- **P3:** cosmetic elsewhere.

A finding is a GitHub issue. A **security** finding is not: report it privately as [SECURITY.md](../../SECURITY.md)
says. The student triages the list; B54 is the fix round.

## 4. Two-person session

One person at a time, on staging, as Maya Khoury (or Karim Haddad for the driver tasks), after its own reset. Say:
"We are testing the app, not you. The data is invented, and your name is not written down." Read a task, then stay
silent; never name a button.

1. As Karim: offer your free seats from the Kaslik exit to CST next Monday, to arrive by 08:05.
2. As Maya: find a ride to CST that morning and ask for a seat.
3. As Karim: somebody wants to ride with you on Monday; accept them.
4. As Maya: tell your driver you will wait by the exit.

| Person | Task | Done without help | Taps | Where they hesitated | Finding |
| ------ | ---- | ----------------- | ---- | -------------------- | ------- |
| P1     |      |                   |      |                      |         |
| P2     |      |                   |      |                      |         |
