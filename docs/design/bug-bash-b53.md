# Bug bash (B53)

> Written Sat 26 Dec 2026, **not run yet**. The date is the student's to choose.
> Cards: [09 B53](09-engineering-workflow.md), [BUILD-STEPS B53](BUILD-STEPS.md). Scenes and personas:
> [demo script](../presentation/demo-script.md).

In the bug bash we try to break the app. The other half of B53, where outside people try to use it, is the kit
[hallway test 1](hallway-test-1.md). Run the bug bash first, so testers do not meet a bug we could have found.

This repository is public: fictitious personas only, and no name, face or phone number of a real person.

## 1. Before you start

1. Staging holds the build to be tested. Write down the commit and the app version.
2. Reset the demo data ([runbook](../runbooks/demo-reset.md)). The reset places Karim's trip relative to its own
   time, so start 10 to 15 minutes later.
3. Two sign-ins at once: the phone as one persona, the emulator as the other.
4. Allow notifications on both.

## 2. Bug bash

Run the live scenes DS-02 to DS-08 of the demo script once on each target, then the rough-use list on the phone.

| Target          | How it is run                                                    | Date | Commit | Result |
| --------------- | ---------------------------------------------------------------- | ---- | ------ | ------ |
| Android phone   | the student, staging build                                       |      |        |        |
| API 26 emulator | the oldest Android we support                                    |      |        |        |
| iOS simulator   | the cloud iOS lane; only what its video shows counts as seen     |      |        |        |

Rough use, one line per try (passed, or the finding's issue number):

| Try                                                                    | Result |
| ---------------------------------------------------------------------- | ------ |
| Airplane mode on Home, on a trip page and in a chat, then back online  |        |
| Press a main button twice, fast (publish, ask, accept, send)           |        |
| System back half way through offering a ride, then come back           |        |
| Close the app during trip day and open it again                        |        |
| Refuse the location permission, then the notification permission       |        |
| Largest system font and largest display size                           |        |
| TalkBack: offer a ride and ask for a seat without looking              |        |
| Turn the phone to landscape on every main screen                       |        |
| Pick a time late in the evening, and a date a week or more ahead       |        |
| Open an old notification about a trip that was cancelled               |        |
| Sign out, sign in as another persona: nothing of the first one remains |        |

## 3. Filing what was found

Every finding becomes a GitHub issue with steps on fictitious data, the target and the commit, and one severity
([09 §3.5](09-engineering-workflow.md)): **P0** data exposure, access bypass, money error, crash on a core flow, data
loss or a demo-blocking bug; the other levels as that section defines them. A P0 stops the line. A security finding
is never written up in a public issue before it is fixed. The student triages the list; B54 is the fix round.
