# Gate G-X3: seat price and Impact USJ (B73)

> Sources: `docs/design/BUILD-STEPS.md` B68–B73, design 09 §10.2 and §10.8 (card B73), design 04 §7 and §8, design 08 §11, §23 and §23.1, `docs/design/x3-pricing-impact.md`; `docs/gates/README.md`. Written at: B73. Drafted Sun 27 Dec 2026 against `main` at `e8edbf749`, by content. No test was re-run for this draft: GREEN rests on the CI run of the pull request that landed the work.

**This is a draft. The gate has not passed.** The formula, the price data pipeline and much of the app are on `main`, switched off. **Deadline: the seat price is fully on `main` by Sat 2 Jan 2027, or price and wallet stay off** (the plan of 27 Dec, pull request #1307, open when this was written).

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What the gate asks

- **Card B73** (09 §10.8): the golden values reproduced on staging; the core suite green; `features.pricing` ON in staging; the UG, TD and SD sections; a clip; the remaining-work note and the next-extra-or-Phase-5 choice. Tag `v0.6.0`.
- **As planned in x3-pricing-impact §7.3:** B69 to B72 on `main`; a migration makes `features.pricing` editable and an admin turns it on in staging; G1 and G2 reproduced on staging with `admin_preview_seat_share`; `e3-01`; C12 and C13 under Playwright and axe.
- **Order** (09 §10.2 and §10.8): G-Q ([G-Q.md](G-Q.md)) is passed before any extra starts, and the gates are taken in order. B68 depends on B67, so G-X1 and G-X2 come first; G-X2 has no record and the traffic adapter (B64) is not built.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **Dependency pass** (S0-163): `deps/g-x3`, recorded in `evidence/deps/g-x3.md`, merged before the gate.
- **Flag:** off until this gate passes (`CLAUDE.md`). The plan of 27 Dec puts price fifth in the order of switching on, from Thu 31 Dec, only if the core is green. That order does not replace this gate.

## The fuel page: the blocker

`supabase/functions/_shared/testing/fuel-page.ts` is **written by hand**: its first page guesses the layout, its second copies only the structure the PC manager described, with invented names, dates and figures. **A real page must replace the sample**, by **Sat 2 Jan** with the rest of the price (x3-pricing-impact §2.3; the plan of 27 Dec).

What is known: on Sat 26 Dec the PC manager ran the reader of head `0ce225c6` on one real read of IPT's page and got 24 Dec 2026 with 2,134,000, 2,152,000 and 1,956,000 LBP per 20 L, all right, and spoiled copies gave no table (comment on [#1169](https://github.com/christoyaz/cousj/pull/1169), 13:54 UTC). That is one week's page, run by hand; the saved page is not in the repository, and no hourly job has read it. The PC manager had also asked that the page not be copied into the repository, which is public. So how a real page replaces the sample has to be settled first: a saved page kept out of the repository and run as a recorded check, or a cut-down copy that the student accepts.

## The card's checks

| #   | Check                                                    | State | Evidence or what it waits for                                                                                                                                                          |
| --- | -------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | G-Q and the earlier gates passed; `deps/g-x3` merged     | OPEN  | None passed. No `evidence/deps/g-x3.md`.                                                                                                                                               |
| 1   | Golden values reproduced on staging                      | OPEN  | GREEN in pgTAP (below). Never run on staging.                                                                                                                                          |
| 2   | Core suite green                                         | OPEN  | One full `core` run passed on `main` at `ed90a59ca` ([run 52065457734](https://github.com/christoyaz/cousj/actions/runs/52065457734)), with the flag off and before the gate's commit. |
| 3   | `features.pricing` ON in staging                         | OPEN  | Off and not editable: the migration that opens the switch is not written.                                                                                                              |
| 4   | UG, TD, SD (and FS) sections                             | OPEN  | Not written (table below).                                                                                                                                                             |
| 5   | Clip                                                     | OPEN  | `e3-01` (`e3/price-lower-free.yaml`) is not written.                                                                                                                                   |
| 6   | Remaining-work note and the next-extra-or-Phase-5 choice | OPEN  | Note below; the choice is the student's.                                                                                                                                               |

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                                                                                      |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                                                                                         |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                                                                                    |
| testssl on staging                                               | OPEN  | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread.                                                                                                                                                                                   |
| Attack script (`security/demo-attacks.sh`)                       | OPEN  | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT. It must be run again on the gate's commit. It has the price case ("Send a price with a seat request"). Who: a thread. |
| TalkBack pass                                                    | OPEN  | No record, for M57 and the share and Impact screens. Who: the phone session.                                                                                                                                                                                      |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                                                                                       |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session.                                                           |

## Already proven

pgTAP, Deno and component tests run in CI on the pull request that landed each piece. None of this was seen on a phone, a simulator or staging.

| What                                                                                            | Mark  | Proof                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seat formula: golden G1 to G14 and L7, the driver only lowers, only an approved fuel row prices | GREEN | `90-seat-price`, `91-seat-price-edges`                                                                                                                                                                      |
| Lock, edits, renewal, settlement, the price stored at publish and on requests                   | GREEN | `98-seat-price-triggers`, `99-seat-price-publish`, `100-seat-price-lock`, `101-seat-settlement`, `102-seat-price-edit`, `103-seat-price-renewal`                                                            |
| Price tables, fuel ingest, hourly job, held jump, manual entry, rules                           | GREEN | `83-price-tables`, `84-pricing-settings`, `85-fuel-ingest`, `88-fuel-price-job`, `92-fuel-entry`, `94-fuel-held`, `100-pricing-rules`; #1296                                                                |
| The page reader and the 13-month removal                                                        | GREEN | `supabase/functions/_shared/fuel-page.test.ts`, `fuel-price-fetch/handler.test.ts`, `prune.test.ts` (hand-written pages)                                                                                    |
| The reader on the real page, one week, run by hand                                              | GREEN | PC manager's comment on #1169, Sat 26 Dec. Its own limit: one week's page only; the change cell was empty that day, so weeks with a change figure are still to be seen; the job fails closed if they differ |
| Member reads of a seat's share                                                                  | GREEN | `104-price-reads`; #1220                                                                                                                                                                                    |
| App: share on publish review, search cards, trip page and request sheet, Trips rows             | CODE  | `apps/mobile/src/features/cost-share/__tests__/` and the screens' tests; #1275, #1280, #1287, #1293                                                                                                         |
| Console: fuel price page (C12), electricity and exchange rate tabs                              | CODE  | `apps/console/src/pages/pricing/*.test.tsx`; #1213, #1289                                                                                                                                                   |
| Impact records, own figures, USJ totals, app screen, console block                              | CODE  | pgTAP `82-impact-records`, `83-impact-*`, `95-admin-stats-impact`; `apps/mobile/src/features/impact/__tests__/`; #1235                                                                                      |

Open, not counted: #1300 (the preview with draft rules) and #1303 (the console's cost-share rules tab).

## Missing, and who supplies it

| #   | Item                                                                                                                                                                                                                                               | Who                                    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | The real page in place of the hand-written sample, by Sat 2 Jan: supply the saved page and say how it may be used                                                                                                                                  | the PC manager                         |
| 2   | The reader's test or recorded check against it                                                                                                                                                                                                     | a thread                               |
| 3   | #1300 and #1303 landed; the preview calculator on the rules tab                                                                                                                                                                                    | a thread                               |
| 4   | App: M57 "How is it calculated?", the M29 invited passenger's page, M19's price sheet (lower or free), the second tap when the amount changed (the server does not yet take the expected amount); LBP and wording checked against the banned words | a thread                               |
| 5   | C13, the vehicle review queue, with `vehicles.review_*` (B71)                                                                                                                                                                                      | a thread                               |
| 6   | Impact's footer still reads "from each ride's distance", while DS-X3-2 expects "distance and car" (x3-pricing-impact §5)                                                                                                                           | a thread                               |
| 7   | The migration that makes `features.pricing` editable, with its pgTAP                                                                                                                                                                               | a thread                               |
| 8   | Demo seed of x3-pricing-impact §7.1: Karim's car and pin, a fuel row, impact records                                                                                                                                                               | a thread                               |
| 9   | PT-PRICE-01 to 03 with rows in `security/pt-coverage.yaml`; PT-BOPLA-05's price part                                                                                                                                                               | a thread                               |
| 10  | `e3-01` with its Impact step, written and run on the emulator; `pricing.spec`, `vehicles.spec`, `stats.spec` with axe                                                                                                                              | a thread                               |
| 11  | Docs (table below); `deps/g-x3`                                                                                                                                                                                                                    | a thread                               |
| 12  | A way to run the `core` suite with the flag on, and that run green                                                                                                                                                                                 | a thread                               |
| 13  | The attack script's run on the gate's commit                                                                                                                                                                                                       | a thread                               |
| 14  | TalkBack on M57 and the share and Impact screens                                                                                                                                                                                                   | the phone session                      |
| 15  | Privacy notice lines for price and Impact (a version after 5, which is ratings, car and photo only)                                                                                                                                                | a thread drafts; the student approves  |
| 16  | The contact address in the reader's User-Agent                                                                                                                                                                                                     | the student                            |
| 17  | The legal ceiling and USJ legal (amounts say "indicative" until then); IPT's permission before production (DG 12 §7.1)                                                                                                                             | the student                            |
| 18  | G1 and G2 on staging with the flag on; the flag itself                                                                                                                                                                                             | the PC manager, with the student's yes |
| 19  | The share, the breakdown and Impact seen on a phone                                                                                                                                                                                                | the phone session                      |
| 20  | B68's design pass signed; the earlier gates; this gate's decision and tag                                                                                                                                                                          | the student                            |

## Privacy notice wording

`privacy@v4` says "No traffic, price, payment or advertising service receives your data today" and that the app has no payments. Lines proposed by the prices thread for the student (comment on [#1145](https://github.com/christoyaz/cousj/pull/1145), Sat 26 Dec), **not approved**:

> When you complete a trip as a passenger, we keep the date, the campus and the distances of your seat, and our estimate of the fuel, carbon dioxide and money that sharing it saved, so that you can see your own impact. If you tell us how you would travel otherwise, we use that answer only for this estimate. Totals for all of USJ are shown without anyone's name. Any amount shown for sharing the cost of a trip is indicative: no payment is made in the app.

The last sentence must change if the test wallet goes on ([G-X6](G-X6.md)).

## Security controls and docs

| Item                                                  | State                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 08 §23 X3: the pricing controls of §11 (PR-1 to PR-8) | T-PRC-01 to 03 are in `90-seat-price`; PT-PRICE-01 to 03 are not in the register.                                                                                                                                                                                        |
| 08 §23.1 checklist, two review rounds                 | Per landing pull request; not re-read for this draft.                                                                                                                                                                                                                    |
| `security/demo-attacks.sh`                            | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT; to be run again on the gate's commit. It has the "Send a price with a seat request" case (`tools/security/demo-attacks.ts`). |
| FS-28                                                 | Every hand part is `TODO(docs)`.                                                                                                                                                                                                                                         |
| UG chapter 06                                         | A table row only.                                                                                                                                                                                                                                                        |
| TD 11                                                 | X3 paragraph is out of date (it says the console page and settlement are not built).                                                                                                                                                                                     |
| SD 12, pricing integrity                              | `TODO(docs)`.                                                                                                                                                                                                                                                            |
| DG 12 §5.1 and §7                                     | The ceiling and the price source are listed as open; the electricity price and CO₂ rule too.                                                                                                                                                                             |

## Remaining work (informational)

- By Sat 2 Jan: items 1 to 10 above. If they are not on `main`, price and the wallet stay off.
- After X3: the later extras and B98–B114, against the submission of Thu 14 Jan 2027.

## What the student would sign

That the golden values hold on staging, that a fuel price is from a real read or is shown as entered by CoUSJ, the privacy wording, the words "indicative" and "cost share", `features.pricing` ON in staging, and whether the next thing is another extra or Phase 5.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.6.0` (the student):
