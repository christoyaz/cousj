# Gate G-X5: emergency screen (B80)

> Sources: `docs/design/BUILD-STEPS.md` B80, design 09 §4.8 and §10.2; `docs/gates/README.md`. Written at: B80. Drafted Sat 26 Dec 2026 against `main`, by content. No test was re-run for this draft: GREEN rests on the CI run of the pull request that landed the work.

**This is a draft. The gate has not passed.** The gate is taken in order after G-X4 (B77); X5's code was built ahead of it.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## The card's checks

| #   | Check (B80)                                              | State | Evidence or what it waits for                                                                                                                                                                                                                                                |
| --- | -------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | B79 done: numbers, screen, entry points, share           | CODE  | pgTAP `87-urgence` and the component tests under `apps/mobile/src/features/emergency/`. Wording review: the B79 screen note.                                                                                                                                                 |
| 2   | `e5-01` passes (dialler, iOS fallback, airplane mode)    | OPEN  | `e2e/maestro/e5/emergency.yaml` has not passed yet: its first emulator run ([51971329344](https://github.com/christoyaz/cousj/actions/runs/51971329344), 26 Dec) reached the dialler and could not come back. Needs an emulator pass, a phone on the network and an iOS run. |
| 3   | Core suite green                                         | OPEN  | The core phone flows have no green full run (G-Q line 1).                                                                                                                                                                                                                    |
| 4   | `features.urgence` ON in staging                         | OPEN  | Off. The student's yes; the console can switch it.                                                                                                                                                                                                                           |
| 5   | Docs                                                     | OPEN  | FS-30 and TD 11 have their X5 parts; FS-30's permissions and data tables are still `TODO(docs)`. UG chapter 06 when the flag goes on.                                                                                                                                        |
| 6   | Clip                                                     | OPEN  | Needs a phone or an emulator.                                                                                                                                                                                                                                                |
| 7   | Remaining-work note and the next-extra-or-Phase-5 choice | OPEN  | Below; the choice is the student's.                                                                                                                                                                                                                                          |

## Remaining work (informational)

- Run `e5-01` (android-e2e, suite `e5-01`), then on a phone with `COUSJ_LAN_IP` for the airplane part, and on the iOS simulator.
- DS-X5-1 shows the passenger's text with the car and plate, which needs X1; the flow runs as the driver.
- Nothing on M50 files a report, so the console's "Urgence screen" report source stays empty (B78, X5-c).

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.8.0` (the student):
