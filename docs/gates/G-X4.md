# Gate G-X4: ratings and reliability counts (B77)

> Sources: `docs/design/BUILD-STEPS.md` B74–B77 and §7, design 08 §13.5 and §23 (row X4), design 09 §4.7, §4.8, §4.14 and §10; `docs/gates/README.md`; `CLAUDE.md`. Written at: B77. Drafted Sat 26 Dec 2026 against `main`, by content.

**This is a draft. The gate has not passed.** Refreshed Sun 27 Dec 2026 against `main` at `e8edbf749` (#1302), by content. No test was re-run for this page: GREEN rests on the file, run or pull request named on the line. Still a draft.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What this gate asks

- **Its card** (`BUILD-STEPS.md` B77; 09 §10): double-blind proven; core suite green; `features.ratings` ON; docs; clip; remaining-work note and the choice. Tag `v0.7.0` (the student).
- **The mini-gate list** (`BUILD-STEPS.md` §7): the checks, the core suite green, the flag ON in staging, the UG, TD and SD sections, a clip, the remaining-work note and the student's choice between the next extra and Phase 5.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **A grouped dependency pass** (S0-163; 09 §4.14 and §10.2): `deps/g-x4` merged, with its record, before the gate passes.
- **Order** (09 §10): no extra starts before G-Q is passed (B55, [G-Q.md](G-Q.md), not passed), and extras are gated one at a time: this gate comes after G-X3 (B73). The code here was built ahead of that order.
- **The flag** (`CLAUDE.md`): `features.ratings` stays OFF until this gate passes. Turning it on in staging is a step of the gate, done by an admin in the console (09 §5, settings), never by a migration that sets the value.
- **The plan of Sun 27 Dec** (PC manager on the student's delegation; note `decisions-27dec-plan`, PR 1307, open when this was written): extras stay off until the test sessions of Tue 29 and Wed 30 Dec are over; from Thu 31 Dec, only if the core is green, they go on in this order: emergency and ratings, comforts, car and photo, group chat, price, wallet. The core suite runs again after each batch, and a red batch goes off again. The same note keeps each extra's gate, privacy wording and sign-off. With G-Q not passed, switching on before the gate passes needs the student to accept the open lines with a reason.

## The card's checks

| #   | Check (B77)                                                                          | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | B74: design pass                                                                     | GREEN | Accepted by the PC manager under the student's delegation, decision X4-a (note `x45-design-accepted`; PR 1204). `docs/steps-status.yaml` has not caught up.                                                                                                                                                                                                                                                                                                     |
| 2   | Double-blind proven (RU-RATE: reveal once both rated within 7 days; average after 3) | GREEN | pgTAP on every pull request: `84-ratings`, `85-ratings-prompt`, `87-rating-summary`, `96-card-ratings`, `97-request-ratings`. PRs 1099, 1108, 1140. No test is labelled with the card's RU-RATE or T-RATE ids. Not shown on a phone.                                                                                                                                                                                                                            |
| 3   | A 1-star rating leaves the Verified mark (T-VER-6)                                   | GREEN | pgTAP `84-ratings`.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 4   | B75, B76: rate screen, own figures, counts on cards, console                         | CODE  | Component tests in `apps/mobile/src/features/ratings/__tests__/`; pgTAP `88-console-ratings`. PRs 1110, 1127, 1138; ratings in the demo seed (PR 1144).                                                                                                                                                                                                                                                                                                         |
| 5   | `e4-01` passes                                                                       | CODE  | `e2e/maestro/e4/double-blind.yaml` passed on the Android emulator on 26 Dec, on a branch ([run 51971332867](https://github.com/christoyaz/cousj/actions/runs/51971332867)). No phone run.                                                                                                                                                                                                                                                                       |
| 6   | Core suite green                                                                     | OPEN  | The `core` suite passed on the Android emulator on `main` at `ed90a59c` on Sun 27 Dec ([run 52065457734](https://github.com/christoyaz/cousj/actions/runs/52065457734): 17 and 18 flows, 0 failed; `a11y/font-scale-2` passed on its second run), with the extras off. It must pass again with this gate's flag on. No way to run the whole suite with a flag on is built (`tools/ci/maestro-run.ts` sets a flag only for one extra's own flow). Who: a thread. |
| 7   | `features.ratings` ON in staging                                                     | OPEN  | Off. Editable on the console (`20261225350200_b77_ratings_switch.sql`, pgTAP `98-ratings-switch-on`). Waits for a privacy notice version that names ratings.                                                                                                                                                                                                                                                                                                    |
| 8   | Docs (UG, TD, SD)                                                                    | OPEN  | SD 06 and 13, FS-29 with hand-written permissions and data tables, TD 11 and UG 06 section 6.4 are written (PRs 1313, 1372). Still owed: the guide's screenshots.                                                                                                                                                                                                                                                                                               |
| 9   | Clip                                                                                 | OPEN  | The emulator run's video is not kept as evidence.                                                                                                                                                                                                                                                                                                                                                                                                               |
| 10  | Dependency pass `deps/g-x4`                                                          | OPEN  | No `evidence/deps/g-x4.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 11  | Remaining-work note and the choice                                                   | OPEN  | Below; the choice is the student's.                                                                                                                                                                                                                                                                                                                                                                                                                             |

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                                                                            |
| ---------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                                                                             |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                                                                                |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                                                                           |
| testssl on staging                                               | OPEN  | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread.                                                                                                                                                                          |
| Attack script (`security/demo-attacks.sh`)                       | OPEN  | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT. It must be run again on the gate's commit. Its two ratings cases (#1372) came after that run. Who: a thread. |
| TalkBack pass                                                    | OPEN  | No record, for M48, M49 and the counts on cards. Who: the phone session.                                                                                                                                                                                 |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                                                                              |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session.                                                  |

## Security and privacy

- **08 §23, row X4:** §13.5 (only the two sides of one booking, after arrival, within 7 days, once each way; double-blind; average after 3; fixed positive tags, no public text; a private report offered at 1–2 stars; on deletion the rater link goes and totals stay) and counts through RPCs only. Proof asked: T-RATE and matrix rows. `security/rls-matrix.yaml` and `security/rpc-matrix.yaml` carry rating entries.
- **Attack script:** since Sun 27 Dec 2026 (#1372) it has two rating cases: reading a single rating about yourself, and a stranger's `submit_rating` (`tools/security/demo-attacks.ts`). No new run is recorded here.
- **Privacy notice:** required. Notice v4 says "The app has no profile photo, car details, ratings or payments today", which would be false with the flag on. No v5 is on `main`. Proposed wording, **not published and not approved**:

  > **Ratings.** After a ride, the driver and the passenger can rate each other from 1 to 5 stars, with optional tags (Punctual, Safe driving, Friendly, Clean car). There is no written comment. A rating counts only once both have rated within 7 days; a rating left alone never counts. No member can read a single rating someone gave them; they see only totals. Their own export lists the ratings they gave. Other members can see an average and a number of ratings once there are at least 3, and counts of late cancellations, no-shows and late arrivals over the last 12 months. They are never used to block or remove anyone automatically. Moderators and administrators can see a member's average, count and tags. The link between a rating and the ride, the person who gave it and its times is removed 12 months after the ride; when an account is deleted, the rater's name is removed and totals stay.

  The thread that drafts v5 checks each sentence against `main` (retention, the export, what staff read) before the student reads it. The sentence quoted above from v4 changes with it.

## What is missing

| #   | Item                                                                                                                       | Who               |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| 1   | Draft privacy notice v5 with the ratings wording, checked against the code                                                 | a thread          |
| 2   | A way to run the `core` suite with the flag on, and that run green                                                         | a thread          |
| 3   | Keep the `e4-01` video as evidence (the clip), from a run on `main`                                                        | a thread          |
| 4   | Keep FS-29, SD 06 and 13 and TD 11 current                                                                                 | a thread          |
| 5   | UG chapter 06, X4 section, with screenshots (once the flag is on)                                                          | a thread          |
| 6   | A test that the request screen passes the counts through, and the `get_ride_request` comment that does not mention ratings | a thread          |
| 7   | A run of the attack script with its two ratings cases                                                                      | a thread          |
| 8   | `deps/g-x4` with `evidence/deps/g-x4.md`                                                                                   | a thread          |
| 9   | Ratings screens on a phone, with TalkBack                                                                                  | the phone session |
| 10  | Read and approve the notice version (legal text)                                                                           | the student       |
| 11  | Publish it on staging and turn the flag on                                                                                 | the PC manager    |
| 12  | G-Q and G-X3 first, or the order waived with a reason                                                                      | the student       |

## What the student would sign

The privacy notice wording for ratings (a legal text), and then the gate: ratings and counts ship, on in staging, double-blind as tested, each open line above green or accepted with a reason, and the choice of the next extra or Phase 5.

## Remaining work (informational, stop rule 3)

No extra has passed its gate. Still being built: X1, X3, X6 and X7; X4 and X5 are built and wait for their gates. X2, traffic only, waits for the student's answer. Then Phase 5 (B98–B114), set against the submission on Thu 14 Jan 2027 (hard deadline Mon 18 Jan, 13:00). The pace was not measured for this page.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.7.0` (the student):
