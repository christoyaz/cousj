# Gate G-X4: ratings and reliability counts (B77)

> Sources: `docs/design/BUILD-STEPS.md` B77, design 09 §4.8 and §10.2; `docs/gates/README.md`. Written at: B77. Drafted Sat 26 Dec 2026 against `main`, by content. No test was re-run for this draft: GREEN rests on the CI run of the pull request that landed the work.

**This is a draft. The gate has not passed.** The gate is taken in order after G-X3 (B73); X4's code was built ahead of it.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## The card's checks

| #   | Check (B77)                                              | State | Evidence or what it waits for                                                                                                                                                                                |
| --- | -------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Double-blind proven                                      | GREEN | pgTAP on every pull request: `84-ratings`, `85-ratings-prompt`, `87-rating-summary`, `88-console-ratings`, `96-card-ratings`, `97-request-ratings`. Not shown on a device (line 5).                          |
| 2   | Core suite green                                         | OPEN  | The pull request suite is green on each X4 landing; the core phone flows have no green full run (G-Q line 1).                                                                                                |
| 3   | `features.ratings` ON in staging                         | OPEN  | Off. Waits for a new privacy notice version (legal text: the student). Also waits for a migration that makes the setting editable (as `b79_urgence_switch` did), with its pgTAP and the console help string. |
| 4   | Docs                                                     | OPEN  | FS-29 and TD 11 have their X4 parts; FS-29's permissions and data tables are still `TODO(docs)`. UG chapter 06 gets its section when the flag goes on (its own rule).                                        |
| 5   | Clip                                                     | OPEN  | Needs a phone or an emulator. `e2e/maestro/e4/double-blind.yaml` (e4-01) is written and has never been run; the Android lane cannot turn the flag on.                                                        |
| 6   | Remaining-work note and the next-extra-or-Phase-5 choice | OPEN  | Below; the choice is the student's.                                                                                                                                                                          |

## Remaining work (informational)

- Run e4-01 on an emulator or the phone; give the lane a way to turn the flag on, add the flow to its second-persona list and give it a longer time limit.
- A migration that makes `features.ratings` editable, with its pgTAP and the console help string (today it cannot be switched on from the console).
- Privacy notice version that names ratings, then `features.ratings` ON in staging.
- Small follow-ups: design 05 has no "as built" line for the counts on M13 and M29; a comment in the requests code and one test name say M32 where the screen is M13; no test that the request screen passes the counts through; `docs/design/a11y-annotations.md` does not mention the counts on M13 and M29; 02 §7.1's `search_trips` row does not name the average; the comment on `get_ride_request` does not mention ratings.
- Console controls for `admin_sanction_departed` and `admin_lift_departed_ban` are not part of X4 and are still owed (B40).

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.7.0` (the student):
