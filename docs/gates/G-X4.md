# Gate G-X4: ratings and reliability counts (B77)

> Sources: `docs/design/BUILD-STEPS.md` B74–B77 and §7, design 08 §13.5 and §23 (row X4), design 09 §4.7, §4.8, §4.14 and §10; `docs/gates/README.md`; `CLAUDE.md`. Written at: B77. Drafted Sat 26 Dec 2026 against `main`, by content.

**This is a draft. The gate has not passed.** Updated Mon 28 Dec 2026 against `main` at `f931b5654` (#1372): the lines dated 28 Dec below; other lines are as of 27 Dec. Refreshed Sun 27 Dec 2026 against `main` at `e8edbf749` (#1302), by content. No test was re-run for this page: GREEN rests on the file, run or pull request named on the line. Still a draft.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What this gate asks

- **Its card** (`BUILD-STEPS.md` B77; 09 §10): double-blind proven; core suite green; `features.ratings` ON; docs; clip; remaining-work note and the choice. Tag `v0.7.0` (the student).
- **The mini-gate list** (`BUILD-STEPS.md` §7): the checks, the core suite green, the flag ON in staging, the UG, TD and SD sections, a clip, the remaining-work note and the student's choice between the next extra and Phase 5.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **A grouped dependency pass** (S0-163; 09 §4.14 and §10.2): `deps/g-x4` merged, with its record, before the gate passes.
- **Order** (09 §10): no extra starts before G-Q is passed (B55, [G-Q.md](G-Q.md), not passed), and extras are gated one at a time: this gate comes after G-X3 (B73). The code here was built ahead of that order.
- **The flag** (`CLAUDE.md`): `features.ratings` stays OFF until this gate passes. Turning it on in staging is a step of the gate, done by an admin in the console (09 §5, settings), never by a migration that sets the value.
- **28 Dec:** the student's answers of 27 and 28 Dec (PR 1248, comments of 18:14Z and 23:56Z): finished extras go on once the core is solid, even with a few gate lines open (done before the final version), in order of readiness and not by date, X5 first and X4 only after the approval of notice v5. The plan below is older where it differs.
- **The plan of Sun 27 Dec** (PC manager on the student's delegation; note `decisions-27dec-plan`, PR 1307, open when this was written): extras stay off until the test sessions of Tue 29 and Wed 30 Dec are over; from Thu 31 Dec, only if the core is green, they go on in this order: emergency and ratings, comforts, car and photo, group chat, price, wallet. The core suite runs again after each batch, and a red batch goes off again. The same note keeps each extra's gate, privacy wording and sign-off. With G-Q not passed, switching on before the gate passes needs the student to accept the open lines with a reason.

## The card's checks

| #   | Check (B77)                                                                          | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------ | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | B74: design pass                                                                     | GREEN | Accepted by the PC manager under the student's delegation, decision X4-a (note `x45-design-accepted`; PR 1204). `docs/steps-status.yaml` has not caught up.                                                                                                                                                                   |
| 2   | Double-blind proven (RU-RATE: reveal once both rated within 7 days; average after 3) | GREEN | pgTAP on every pull request: `84-ratings`, `85-ratings-prompt`, `87-rating-summary`, `96-card-ratings`, `97-request-ratings`. 28 Dec: a member reads only their own totals, never a single rating (the student's decision of 27 Dec; #1372). No test is labelled with the card's RU-RATE or T-RATE ids. Not shown on a phone. |
| 3   | A 1-star rating leaves the Verified mark (T-VER-6)                                   | GREEN | pgTAP `84-ratings`.                                                                                                                                                                                                                                                                                                           |
| 4   | B75, B76: rate screen, own figures, counts on cards, console                         | CODE  | Component tests in `apps/mobile/src/features/ratings/__tests__/`; pgTAP `88-console-ratings`. PRs 1110, 1127, 1138; ratings in the demo seed (PR 1144).                                                                                                                                                                       |
| 5   | `e4-01` passes                                                                       | CODE  | Passed on the Android emulator on `main` at `8b48fb03c`, 27 Dec ([run 52150889970](https://github.com/christoyaz/cousj/actions/runs/52150889970)). That is before #1372. No phone run.                                                                                                                                        |
| 6   | Core suite green                                                                     | CODE  | Suite `core+ratings` passed, both parts, on `main` at `7729b2ca9`, 27 Dec ([run 52135899507](https://github.com/christoyaz/cousj/actions/runs/52135899507), reported by the PC manager on PR 1305). That is before #1372, so it is run once more on the gate's commit.                                                        |
| 7   | `features.ratings` ON in staging                                                     | OPEN  | Off. Editable on the console (`20261225350200_b77_ratings_switch.sql`, pgTAP `98-ratings-switch-on`). Waits for privacy notice version 5 to be published there, and for the PC manager's go.                                                                                                                                  |
| 8   | Docs (UG, TD, SD)                                                                    | OPEN  | SD 06 and 13, FS-29 with hand-written permissions and data tables, TD 11 and UG 06 section 6.4 are written (PRs 1313, 1372, 1373). Still owed: the guide's screenshots.                                                                                                                                                       |
| 9   | Clip                                                                                 | OPEN  | Run 52150889970 has a video (artifact `android-scenes-34-full-portrait-light-1.0-1`, kept until 27 Mar 2027), made before #1372. No clip is accepted or kept outside GitHub.                                                                                                                                                  |
| 10  | Dependency pass `deps/g-x4`                                                          | OPEN  | No `evidence/deps/g-x4.md`.                                                                                                                                                                                                                                                                                                   |
| 11  | Remaining-work note and the choice                                                   | OPEN  | Below; the choice is the student's.                                                                                                                                                                                                                                                                                           |

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                                                                                                                                                                    |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                                                                                                                                                                       |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                                                                                                                                                                  |
| testssl on staging                                               | GREEN | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread. **31 Dec:** [run 53035910133](https://github.com/christoyaz/cousj/actions/runs/53035910133) (hand-started, `main` at `e3b517520`): grade A+ with no HIGH or CRITICAL finding (lower ones are not counted) on the staging console, API, sign-in and tiles names. |
| Attack script (`security/demo-attacks.sh`)                       | GREEN | [28 Dec run](../../evidence/security/g-x4-attacks-2026-12-28.md) on the local stack at `f931b5654`: every attempt that can run was refused, the two ratings cases included; the two wallet cases print NOT BUILT.                                                                                                                               |
| TalkBack pass                                                    | OPEN  | No record, for M48, M49 and the counts on cards. Who: the phone session.                                                                                                                                                                                                                                                                        |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                                                                                                                                                                     |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session.                                                                                                                                         |

## Security and privacy

- **08 §23, row X4:** §13.5 (only the two sides of one booking, after arrival, within 7 days, once each way; double-blind; average after 3; fixed positive tags, no public text; a private report offered at 1–2 stars; on deletion the rater link goes and totals stay) and counts through RPCs only. Proof asked: T-RATE and matrix rows. `security/rls-matrix.yaml` and `security/rpc-matrix.yaml` carry rating entries.
- **Attack script:** the design names no X4 case. Two were added: reading a single rating about yourself, and rating a ride one was not on.
- **Privacy notice:** required. Notice v4 says the app has no ratings. The student approved version 5 on Mon 28 Dec as written in `privacy-v5-final-b-27dec.md` (reported by the PC manager; details on PR 1248). Its ratings sentences go live only with ratings. Any new wording goes back to the student.

## What is missing

Done on 28 Dec: #1372 is on `main` and deployed to staging (`deploy-staging` succeeded at `f931b5654`), and each
[Ratings] sentence of notice v5 was checked against the code. One is wider than the screens: search
results and waiting requests send the average to the app, which draws it on the profile card only. One reads two
ways: "you never see ... the ones you gave" is true of the app, while the data download does list them, as a later
sentence of the notice says.

The PC manager reported on 28 Dec, 02:57 Beirut, that one ratings sentence of the approved notice is wrong and
that its correction goes to the student. Until then ratings stay off and nothing is published. The same message: by
the student's answer of 27 Dec extras go on, on staging only, with gate lines open, once the core is solid, emergency
first; a real fault still blocks a switch. The open lines here stay open, unticked.

To switch ratings on for staging:

| #   | Item                                                               | Who            |
| --- | ------------------------------------------------------------------ | -------------- |
| 1   | Run `core+ratings` and `e4-01` once more on `main` with #1372      | the PC manager |
| 2   | Publish v5's ratings sentences, once the corrected one is approved | the PC manager |
| 3   | Give the go, after emergency (X5) and once the core is solid       | the PC manager |
| 4   | Turn on `features.ratings` on the console                          | the PC manager |

To pass the gate (the switch does not wait for these, by the student's answer of 27 Dec):

| #   | Item                                                                  | Who               |
| --- | --------------------------------------------------------------------- | ----------------- |
| 5   | Ratings screens (M48, M49, counts on cards) on a phone, with TalkBack | the phone session |
| 6   | UG 06.4 screenshots, once the flag is on                              | a thread          |
| 7   | A clip kept from a run with #1372                                     | a thread          |
| 8   | `deps/g-x4`, after the full demo run                                  | a thread          |
| 9   | The gate level (R4) lines above that are still OPEN                   | as named there    |
| 10  | G-Q and G-X3 before this gate passes (not before the staging switch)  | the student       |

## What the student would sign

The privacy notice wording for ratings was approved on 28 Dec (PR 1248), except for one ratings sentence whose correction still needs approval. Left to sign are that sentence and the gate: ratings and counts ship, on in staging, double-blind as tested, each open line above green or accepted with a reason, and the choice of the next extra or Phase 5.

## Remaining work (informational, stop rule 3)

No extra has passed its gate. Still being built: X1, X3, X6 and X7; X4 and X5 are built and wait for their gates. X2 is only the "See live traffic" button to Google Maps (the student, 27 Dec). Then Phase 5 (B98–B114), set against the submission on Thu 14 Jan 2027 (hard deadline Mon 18 Jan, 13:00). The pace was not measured for this page.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.7.0` (the student):
