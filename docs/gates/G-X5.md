# Gate G-X5: emergency screen (B80)

> Sources: `docs/design/BUILD-STEPS.md` B78–B80 and §7, design 08 §23 (row X5), design 09 §4.8, §4.14 and §10; `docs/gates/README.md`; `CLAUDE.md`. Written at: B80. Drafted Sat 26 Dec 2026 against `main`, by content.

**This is a draft. The gate has not passed.** Refreshed Sun 27 Dec 2026 against `main` at `e8edbf749` (#1302), by content. No test was re-run for this page: GREEN rests on the file, run or pull request named on the line. Still a draft.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What this gate asks

- **Its card** (`BUILD-STEPS.md` B80; 09 §10): core suite green; `features.urgence` ON; docs; clip; remaining-work note and the choice. Tag `v0.8.0` (the student).
- **The mini-gate list** (`BUILD-STEPS.md` §7): the checks, the core suite green, the flag ON in staging, the UG, TD and SD sections, a clip, the remaining-work note and the student's choice between the next extra and Phase 5.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **A grouped dependency pass** (S0-163; 09 §4.14 and §10.2): `deps/g-x5` merged, with its record, before the gate passes.
- **Order** (09 §10): no extra starts before G-Q is passed (B55, [G-Q.md](G-Q.md), not passed), and extras are gated one at a time: this gate comes after G-X4 (B77). The code here was built ahead of that order.
- **The flag** (`CLAUDE.md`): `features.urgence` stays OFF until this gate passes. Turning it on in staging is a step of the gate, done by an admin in the console (09 §5, settings), never by a migration that sets the value.
- **The plan of Sun 27 Dec** (PC manager on the student's delegation; note `decisions-27dec-plan`, PR 1307, open when this was written): extras stay off until the test sessions of Tue 29 and Wed 30 Dec are over; from Thu 31 Dec, only if the core is green, they go on in this order: emergency and ratings, comforts, car and photo, group chat, price, wallet. The core suite runs again after each batch, and a red batch goes off again. The same note keeps each extra's gate, privacy wording and sign-off. With G-Q not passed, switching on before the gate passes needs the student to accept the open lines with a reason.

## The card's checks

| #   | Check (B80)                                           | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ----------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | B78: design pass                                      | GREEN | Accepted by the PC manager under the student's delegation, decisions X5-a to X5-c (note `x45-design-accepted`; PR 1204). `docs/steps-status.yaml` and the B78 note of 26 Dec still read "not signed".                                                                                                                                                                                                                                                           |
| 2   | B79: numbers, screen, entry points, share             | CODE  | pgTAP `87-urgence`, `88-urgence-switch-on`; component tests in `apps/mobile/src/features/emergency/__tests__/`. PRs 1092, 1100, 1103, 1184, 1201.                                                                                                                                                                                                                                                                                                               |
| 3   | B79: the wording review recorded                      | GREEN | `docs/decisions-log.md`, Thu 24 Dec, B79 row "Wording review (Claude)". Not seen by the student on a screen.                                                                                                                                                                                                                                                                                                                                                    |
| 4   | `e5-01` passes (dialler, iOS fallback, airplane mode) | OPEN  | `e2e/maestro/e5/emergency.yaml` passed on the Android emulator on 26 Dec, on a branch ([run 51978602027](https://github.com/christoyaz/cousj/actions/runs/51978602027)). Over adb the airplane part may still reach the stack. No phone run and no iOS run.                                                                                                                                                                                                     |
| 5   | Core suite green                                      | OPEN  | The `core` suite passed on the Android emulator on `main` at `ed90a59c` on Sun 27 Dec ([run 52065457734](https://github.com/christoyaz/cousj/actions/runs/52065457734): 17 and 18 flows, 0 failed; `a11y/font-scale-2` passed on its second run), with the extras off. It must pass again with this gate's flag on. No way to run the whole suite with a flag on is built (`tools/ci/maestro-run.ts` sets a flag only for one extra's own flow). Who: a thread. |
| 6   | `features.urgence` ON in staging                      | OPEN  | Off. The switch is editable on the console (`20261225347600_b79_urgence_switch.sql`).                                                                                                                                                                                                                                                                                                                                                                           |
| 7   | Docs (UG, TD, SD)                                     | OPEN  | FS-30 and the TD 11 section are written; FS-30's permissions and data tables are `TODO(docs)`; `docs/sd/13` still has its Urgence `TODO(docs)`; UG chapter 06 has no section.                                                                                                                                                                                                                                                                                   |
| 8   | Clip                                                  | OPEN  | The emulator run's video is not kept as evidence.                                                                                                                                                                                                                                                                                                                                                                                                               |
| 9   | Dependency pass `deps/g-x5`                           | OPEN  | No `evidence/deps/g-x5.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 10  | Remaining-work note and the choice                    | OPEN  | Below; the choice is the student's.                                                                                                                                                                                                                                                                                                                                                                                                                             |

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                                                                                     |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                                                                                        |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                                                                                   |
| testssl on staging                                               | OPEN  | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread.                                                                                                                                                                                  |
| Attack script (`security/demo-attacks.sh`)                       | OPEN  | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT. It must be run again on the gate's commit. It has no case for the Emergency screen or the share card. Who: a thread. |
| TalkBack pass                                                    | OPEN  | No record, for M50 and its entry points. Who: the phone session.                                                                                                                                                                                                 |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                                                                                      |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session.                                                          |

## Security and privacy

- **08 §23, row X5:** `tel:` links only; trip details shared only through the OS share sheet by the member; numbers admin-configurable, each with a source and a "checked on" date; no monitoring promise. Proof asked: a UI test and the wording review (checks 2 and 3).
- **Attack script:** the design names no X5 case. A refusal worth showing, if a thread adds one: `get_trip_share_card` for a trip the caller is not on, and with the flag off.
- **Privacy notice:** no new wording is recorded as required for X5. Notice v4 (`docs/sd/published/privacy-v4.md`) does not mention the Emergency screen or sharing trip details. The share is text the member sends from their own phone (FS-30: names, place, times, a trip reference, and the car and plate when `features.vehicles` is on). Who decides whether v5 gets a sentence: the student. Possible sentence, not published: "On the Emergency screen you can share your trip's details (names, place, times and, when cars are on, the car and plate) with anyone you choose, through your phone's own sharing. CoUSJ does not monitor trips and calls nobody."

## What is missing

| #   | Item                                                                                | Who               |
| --- | ----------------------------------------------------------------------------------- | ----------------- |
| 1   | A way to run the `core` suite with the flag on, and that run green                  | a thread          |
| 2   | Keep the `e5-01` video as evidence (the clip), from a run on `main`                 | a thread          |
| 3   | FS-30 permissions and data tables, SD 13 Urgence text, TD 11 kept current           | a thread          |
| 4   | UG chapter 06, X5 section, with screenshots from the flow (once the flag is on)     | a thread          |
| 5   | `deps/g-x5` with `evidence/deps/g-x5.md`                                            | a thread          |
| 6   | A share-card case in the attack script (optional) and the script's run              | a thread          |
| 7   | `e5-01` on a phone on the network (`COUSJ_LAN_IP`, the airplane part), and TalkBack | the phone session |
| 8   | An iOS simulator run that shows the no-dialler text (lane video)                    | a thread          |
| 9   | Yes to `features.urgence` on in staging, then the switch in the console             | the student       |
| 10  | Whether the next privacy notice names the share                                     | the student       |
| 11  | G-Q and G-X4 first, or the order waived with a reason                               | the student       |

## What the student would sign

That the emergency screen ships: it is on in staging, it dials nothing by itself and monitors nothing, the numbers 112, 140 and 125 and their sources are accepted, each open line above is green or accepted with a reason, and the choice of the next extra or Phase 5. DS-X5-1 shows the car and plate only when X1 is on (X5-b).

## Remaining work (informational, stop rule 3)

No extra has passed its gate. Still being built: X1, X3, X6 and X7; X4 and X5 are built and wait for their gates. X2, traffic only, waits for the student's answer. Then Phase 5 (B98–B114), set against the submission on Thu 14 Jan 2027 (hard deadline Mon 18 Jan, 13:00). The pace was not measured for this page. Nothing on M50 files a report, so the console's "Urgence screen" report source stays empty (X5-c, accepted).

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.8.0` (the student):
