# Gate G-Q: core quality gate (B55)

> Sources: `docs/design/BUILD-STEPS.md` B55, design 09 §4.8 (R4), §9.4 and §10.2; `docs/gates/README.md`. Written at: B55. Drafted Thu 24 Dec 2026 against `main` at `ad04ed28`, by content. No test was re-run for this draft: GREEN rests on the file or the dated run named on the line.

**This is a draft. The gate has not passed.** A gate passes when every line is green, or accepted with a reason (09 §4.8, R4). Tag `v0.3.0` and the decision are the student's (09 §7.1). The G-F record ([G-F.md](G-F.md), B22) lands in the same pull request as this one; the G-C record (B48) is not written.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## The card's checks

| #   | Check (B55)                                                                                      | State | Evidence or what it waits for                                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------ | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | B49 done: core flows stable on Android, iOS evidence set, baseline                               | OPEN  | Maestro flows are in `e2e/maestro/`. No three green nights (`nightly.yml` has no Android job), no iOS video, no performance record. The two latest finished manual Android runs on `main` failed (`android-e2e.yml` runs 51509266795 and 51486775112, 24 Dec). |
| 2   | B50 done: scans, attack script, 0 open High                                                      | OPEN  | Local penetration tests exist (`tools/pentest/`, register `security/pt-coverage.yaml`, with partial and not-built rows). No `security/demo-attacks.sh`, no reports pack, no MobSF (needs an APK), no TLS scan.                                                 |
| 3   | B50a done: WAF lane                                                                              | CODE  | A test WAF runs on a developer machine (`tools/waf/lane.int.test.ts`, ADR 0026). No `waf-*` host, no weekly run, no run on staging (SD Annex I).                                                                                                               |
| 4   | B51 done: core TD and SD chapters                                                                | OPEN  | Drafts in `docs/td/` and `docs/sd/` still hold `TODO(docs)`; the student's review is owed.                                                                                                                                                                     |
| 5   | B52 done: UG, AG, IG and DG drafts                                                               | OPEN  | Drafts on `main`. The user guide has no member screenshots; the install guide has not been followed on a PC (its transcript of 23 Dec is a cloud Linux run).                                                                                                   |
| 6   | B53 done: bug bash and hallway test                                                              | OPEN  | No record of either; needs two or more people (student).                                                                                                                                                                                                       |
| 7   | B54 done: 0 open P0, P1s fixed or accepted                                                       | OPEN  | Waits for B53's list.                                                                                                                                                                                                                                          |
| 8   | Brief: sign-in with the institutional account                                                    | CODE  | Local Keycloak stand-in (`tools/keycloak/gotrue.int.test.ts`, `supabase/tests/hooks/`). USJ's Microsoft sign-in was never tried.                                                                                                                               |
| 9   | Brief: publish, change, cancel trips                                                             | CODE  | `supabase/tests/database/19-publish-trip.test.sql`, `38-trip-edits.test.sql`, `36-cancel.test.sql`. Not every change has an app screen (FS-12).                                                                                                                |
| 10  | Brief: search and view trips                                                                     | CODE  | `21-search-trips.test.sql`, `20-trip-read.test.sql`, `apps/mobile/src/features/find`.                                                                                                                                                                          |
| 11  | Brief: join requests                                                                             | CODE  | `24-request-rpcs.test.sql`, `28-accept.test.sql`, `29-decline.test.sql`. A weekly seat cannot be booked.                                                                                                                                                       |
| 12  | Brief: driver and passenger messages                                                             | CODE  | `36-send-message.test.sql`, `apps/mobile/src/features/chat/__tests__/`.                                                                                                                                                                                        |
| 13  | Brief: notifications                                                                             | CODE  | `tools/push/dispatch.int.test.ts` against a fake push server; no push to a real phone is recorded.                                                                                                                                                             |
| 14  | Every security row of the RCM has evidence on the core build                                     | OPEN  | `docs/rcm.yaml`: 115 rows, 103 `planned` and 12 `in-progress`, none finished.                                                                                                                                                                                  |
| 15  | Core docs merged, no `TODO(docs)` in core chapters (09 §9.4)                                     | OPEN  | TD, SD, IG, DG, UG, FS, AG and the index `docs/README.md` exist as drafts with `TODO(docs)` left.                                                                                                                                                              |
| 16  | Core deck v0 (about 10 slides) merged                                                            | OPEN  | Not on `main`; a branch holds a draft.                                                                                                                                                                                                                         |
| 17  | Recorded core demo (phone and emulator, timed; second campus; student personas only; iOS videos) | OPEN  | No tape. `evidence/index.md` lists one 30 s phone clip of the launch (B04d).                                                                                                                                                                                   |
| 18  | Zero quarantined flows                                                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass (line 1).                                                                                                                                           |
| 19  | The answer "yes" recorded by the student                                                         | OPEN  | Below.                                                                                                                                                                                                                                                         |

## The gate level (R4, 09 §4.8)

| Check                                                       | State | Evidence or what it waits for                                                                                                 |
| ----------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------- |
| R1 static, unit and database suites                         | GREEN | `nightly.yml` run 51503793813 (24 Dec, at `4149e4ae`): `pr-suite` static, unit and db passed. `main` has moved since.         |
| R2 nightly on staging                                       | OPEN  | The nightly has no Android, console-on-staging or staging log-search job.                                                     |
| R3 weekly lanes                                             | OPEN  | `weekly.yml` run 50610576113 (20 Dec, at `5b1ddfd7`) only checked the docs and built the PDFs; no R3 lane of 09 §4.8 has run. |
| T-full device matrix                                        | OPEN  | No device record.                                                                                                             |
| MobSF on the release-candidate APK                          | OPEN  | No release candidate, no scan.                                                                                                |
| testssl on staging                                          | OPEN  | No record. The uptime probe (run 51488011341, 24 Dec) shows HTTPS answers, not a grade.                                       |
| Attack script                                               | OPEN  | `security/demo-attacks.sh` does not exist.                                                                                    |
| TalkBack pass on core screens                               | OPEN  | No record.                                                                                                                    |
| Campus sweep (`find-01` for every active campus on staging) | OPEN  | Not built as a sweep; needs a phone or emulator run against staging.                                                          |

## Dependency pass (09 §10.2)

| Check                                                       | State | Evidence or what it waits for                                                                                            |
| ----------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------ |
| Grouped pass `deps/g-q` merged, with `evidence/deps/g-q.md` | OPEN  | Not taken. The gate cannot pass without it; it includes the advisory review (ADR 0005). `evidence/deps/g-f.md` is G-F's. |

## What still needs a person or a device (informational)

The student: phone runs, the recording, the hallway test, review of the docs and legal texts, the iOS run, the tag. Claude: the dependency pass, the deck merge, the attack script and reports pack, the missing nightly jobs, the RCM evidence, the `TODO(docs)`.

## The question

> **If we stopped here, could we submit and do well?**

Answer (the student):

## Sign-off (the student)

Decision:

Decided by:

Date:
