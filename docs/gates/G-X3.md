# Gate G-X3: seat price and Impact USJ (B73)

> Sources: `docs/design/BUILD-STEPS.md` B68–B73, design 09 §10.2 and §10.8 (card B73), design 04 §7 and §8, design 08 §11, §23 and §23.1, `docs/design/x3-pricing-impact.md`; `docs/gates/README.md`. Written at: B73. Drafted Sun 27 Dec 2026 against `main` at `e8edbf749`, by content.
> No test was re-run for this draft: GREEN rests on the CI run of the pull request that landed the work. The docs rows and items 2 to 4 of the missing list were updated Mon 28 Dec.

**This is a draft. The gate has not passed.** The formula, the price data pipeline and much of the app are on `main`, switched off. **Deadline: the seat price is fully on `main` by Sat 2 Jan 2027, or price and wallet stay off** (the plan of 27 Dec, pull request #1307, open when this was written).

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What the gate asks

- **Card B73** (09 §10.8): the golden values reproduced on staging; the core suite green; `features.pricing` ON in staging; the UG, TD and SD sections; a clip; the remaining-work note and the next-extra-or-Phase-5 choice. Tag `v0.6.0`.
- **As planned in x3-pricing-impact §7.3:** B69 to B72 on `main`; a migration makes `features.pricing` editable and an admin turns it on in staging; G1 and G2 reproduced on staging with `admin_preview_seat_share`; `e3-01`; C12 and C13 under Playwright and axe.
- **Order** (09 §10.2 and §10.8): G-Q ([G-Q.md](G-Q.md)) is passed before any extra starts, and the gates are taken in order. B68 depends on B67, so G-X1 and G-X2 come first; G-X2 has no record and the traffic adapter (B64) is not built.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **The student's answer of Sun 27 Dec** (about 20:10): once the core is solid, extras may go on, on staging only, even with some lines here open. The open lines stay written here and are not ticked; a real fault still blocks a switch.
- **Dependency pass** (S0-163): `deps/g-x3`, recorded in `evidence/deps/g-x3.md`, merged before the gate.
- **Flag:** off until this gate passes (`CLAUDE.md`). The plan of 27 Dec puts price fifth in the order of switching on, from Thu 31 Dec, only if the core is green. That order does not replace this gate.

## The fuel page: checked, not copied

The test pages in `supabase/functions/_shared/testing/fuel-page.ts` stay **written by hand**. Both carry the date and prices IPT published on 25 Sep 2026: the first guesses the layout around them, the second follows the real page's structure, matched by hand. The PC manager asked first that IPT's page not be copied into this public repository, later that a real page replace the sample. Claude's choice, accepted for the student by the PC manager on 27 Dec 2026 ("your choice is fine, the record stays and the sample stays made up", a message in the project chat): keep the page out, record a check of the reader on it, and match the hand-written page's elements and attributes to what the reader judges on the real one.

The check, Sun 27 Dec 2026 15:38 UTC, reader as of `8e737380`, on one read of https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices made that day from a cloud session (145,075 bytes, SHA-256 `c071d73625be5c733f017e36bb16fd30d3ced80dc7b4de7321053d96ef2361da`):

```
as served: {"effectiveOn":"2026-12-24","ron95":2134000,"ron98":2152000,"diesel":1956000}
impossible date: null
second price line lower down: null
price table hidden: null
price in words: null
page cut short: null
```

The last five are spoiled copies of the same read. It is one week's page: the change cell was empty, and no hourly job has read it. A page the reader does not know gives no table, and an admin enters the price by hand.

## The card's checks

| #   | Check                                                    | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                            |
| --- | -------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | G-Q and the earlier gates passed; `deps/g-x3` merged     | OPEN  | None passed. No `evidence/deps/g-x3.md`.                                                                                                                                                                                                                                                                                                                 |
| 1   | Golden values reproduced on staging                      | OPEN  | GREEN in pgTAP (below). Never run on staging.                                                                                                                                                                                                                                                                                                            |
| 2   | Core suite green                                         | OPEN  | One full `core` run passed on `main` at `ed90a59ca` ([run 52065457734](https://github.com/christoyaz/cousj/actions/runs/52065457734)), with the flag off and before the gate's commit.                                                                                                                                                                   |
| 3   | `features.pricing` ON in staging                         | OPEN  | Off. The switch can be turned once `20261225367350_b71_pricing_switch.sql` is deployed; not before items 6 and 6b below.                                                                                                                                                                                                                                 |
| 4   | UG, TD, SD (and FS) sections                             | OPEN  | FS-28, TD 11, SD 12 and UG 06 section 6.3 written Mon 28 Dec, with the flag off; screenshots owed.                                                                                                                                                                                                                                                       |
| 5   | Clip                                                     | OPEN  | `e3-01` (`e3/price-lower-free.yaml`) is written, never run. **Correction, 2 Jan 2027:** it had run: suite `e3-01` passed on an emulator on 28 Dec ([run 52267843589](https://github.com/christoyaz/cousj/actions/runs/52267843589), `main` at `38eb54401`). The flow has changed since, and no run of the newer file is recorded here. No clip is filed. |
| 6   | Remaining-work note and the next-extra-or-Phase-5 choice | OPEN  | Note below; the choice is the student's.                                                                                                                                                                                                                                                                                                                 |

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                                                                                                                                                                    |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                                                                                                                                                                       |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                                                                                                                                                                  |
| testssl on staging                                               | GREEN | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread. **31 Dec:** [run 53035910133](https://github.com/christoyaz/cousj/actions/runs/53035910133) (hand-started, `main` at `e3b517520`): grade A+ with no HIGH or CRITICAL finding (lower ones are not counted) on the staging console, API, sign-in and tiles names. |
| Attack script (`security/demo-attacks.sh`)                       | OPEN  | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT. It must be run again on the gate's commit. It has the price case ("Send a price with a seat request"). Who: a thread.                                                                               |
| TalkBack pass                                                    | OPEN  | No record, for M57 and the share and Impact screens. Who: the phone session.                                                                                                                                                                                                                                                                    |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                                                                                                                                                                     |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session.                                                                                                                                         |

Your impact and the Impact USJ block have their own switch, `features.impact` (Thu 31 Dec 2026), so they can open before the
prices. Before it goes on: the student's yes, and these words published. The
savings records lines (fuel, CO2 and money; approved 28 Dec, in notice version 5) and, from the seat price sentences
approved 31 Dec, "You can say how you would otherwise have travelled; it is used to estimate savings." and "Your own
savings are shown to you; totals for all of USJ are shown without names." Those two publish with the price, so opening
impact first needs the student's word on publishing them earlier.
With prices off no new fuel
price is read, so money comes from the last approved one: enter a current fuel price and exchange rate by hand first, or accept the old ones.

## Already proven

pgTAP, Deno and component tests run in CI on the pull request that landed each piece. None of this was seen on a phone, a simulator or staging.

| What                                                                                            | Mark  | Proof                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seat formula: golden G1 to G14 and L7, the driver only lowers, only an approved fuel row prices | GREEN | `90-seat-price`, `91-seat-price-edges`                                                                                                                                                                                                                    |
| Lock, edits, renewal, settlement, the price stored at publish and on requests                   | GREEN | `98-seat-price-triggers`, `99-seat-price-publish`, `100-seat-price-lock`, `101-seat-settlement`, `102-seat-price-edit`, `103-seat-price-renewal`                                                                                                          |
| Price tables, fuel ingest, hourly job, held jump, manual entry, rules                           | GREEN | `83-price-tables`, `84-pricing-settings`, `85-fuel-ingest`, `88-fuel-price-job`, `92-fuel-entry`, `94-fuel-held`, `100-pricing-rules`; #1296                                                                                                              |
| The page reader and the 13-month removal                                                        | GREEN | `supabase/functions/_shared/fuel-page.test.ts`, `fuel-price-fetch/handler.test.ts`, `prune.test.ts` (hand-written pages)                                                                                                                                  |
| The reader on the real page, one week, run by hand                                              | GREEN | PC manager's comment on #1169, Sat 26 Dec; the same week's page again on 27 Dec (above). Its own limit: one week's page only; the change cell was empty that day, so weeks with a change figure are still to be seen; the job fails closed if they differ |
| Member reads of a seat's share                                                                  | GREEN | `104-price-reads`; #1220                                                                                                                                                                                                                                  |
| App: share on publish review, search cards, trip page and request sheet, Trips rows             | CODE  | `apps/mobile/src/features/cost-share/__tests__/` and the screens' tests; #1275, #1280, #1287, #1293                                                                                                                                                       |
| Console: fuel price page (C12), electricity and exchange rate tabs                              | CODE  | `apps/console/src/pages/pricing/*.test.tsx`; #1213, #1289                                                                                                                                                                                                 |
| Impact records, own figures, USJ totals, app screen, console block                              | CODE  | pgTAP `82-impact-records`, `83-impact-*`, `95-admin-stats-impact`; `apps/mobile/src/features/impact/__tests__/`; #1235                                                                                                                                    |

Since the table above: the preview with draft rules (#1300) and the console's cost-share rules tab (#1303) landed.

## Missing, and who supplies it

| #   | Item                                                                                                                                                                                      | Who                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | Done: the recorded check is accepted in place of a real page in the repository (the PC manager, 27 Dec 2026)                                                                              | nobody                                 |
| 2   | Done: the preview calculator is on the rules tab                                                                                                                                          | nobody                                 |
| 3   | App: LBP and wording checked against the banned words. M57, the price sheet, the second tap, the invited passenger's amount (#1365) and the publish sheet's link to M57 (#1379) are built | a thread                               |
| 4   | Done: the car review queue (B59, B71)                                                                                                                                                     | nobody                                 |
| 5   | Done: Impact's footer reads "from each ride's distance and car" (#1354)                                                                                                                   | nobody                                 |
| 6   | Done: `features.pricing` is editable and still off (`121-pricing-switch-on`)                                                                                                              | nobody                                 |
| 6b  | Before the flag goes on: a pin edit writes the trip's priced distance and drive (decisions log, B70, 26 Dec); `features.vehicles` is on first, or every new trip is free and stays free   | a thread; the student                  |
| 7   | Demo seed of x3-pricing-impact §7.1: the fuel row and the impact records are seeded; Karim's car and the pin's 20.3 km route are owed                                                     | a thread                               |
| 8   | PT-PRICE-01 to 03 with rows in `security/pt-coverage.yaml`; PT-BOPLA-05's price part                                                                                                      | a thread                               |
| 9   | `e3-01` with its Impact step, written and run on the emulator; `pricing.spec`, `vehicles.spec`, `stats.spec` with axe                                                                     | a thread                               |
| 10  | Docs (table below); `deps/g-x3`                                                                                                                                                           | a thread                               |
| 11  | A way to run the `core` suite with the flag on, and that run green                                                                                                                        | a thread                               |
| 12  | The attack script's run on the gate's commit                                                                                                                                              | a thread                               |
| 13  | TalkBack on M57 and the share and Impact screens                                                                                                                                          | the phone session                      |
| 14  | Privacy notice lines for price and Impact (a version after 5, which is ratings, car and photo only)                                                                                       | a thread drafts; the student approves  |
| 15  | The contact address in the reader's User-Agent                                                                                                                                            | the student                            |
| 16  | The legal ceiling and USJ legal (amounts say "indicative" until then); IPT's permission before production (DG 12 §7.1)                                                                    | the student                            |
| 17  | G1 and G2 on staging with the flag on; the flag itself                                                                                                                                    | the PC manager, with the student's yes |
| 18  | The share, the breakdown and Impact seen on a phone                                                                                                                                       | the phone session                      |
| 19  | B68's design pass signed; the earlier gates; this gate's decision and tag                                                                                                                 | the student                            |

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
| FS-28                                                 | Hand parts written; its permissions and data tables are generated (Thu 31 Dec).                                                                                                                                                                                          |
| UG chapter 06                                         | Section 6.3, switched off. Screenshots owed.                                                                                                                                                                                                                             |
| TD 11                                                 | X3 brought up to date Mon 28 Dec.                                                                                                                                                                                                                                        |
| SD 12, pricing integrity                              | Controls and evidence written; the PT-PRICE tests are owed.                                                                                                                                                                                                              |
| DG 12 §5.1 and §7                                     | The ceiling and the price source are listed as open; the electricity price and CO₂ rule too.                                                                                                                                                                             |

## Remaining work (informational)

- By Sat 2 Jan: items 1 to 9 above. If they are not on `main`, price and the wallet stay off.
- After X3: the later extras and B98–B114, against the submission of Thu 14 Jan 2027.

## What the student would sign

That the golden values hold on staging, that a fuel price is from a real read or is shown as entered by CoUSJ, the privacy wording, the words "indicative" and "cost share", `features.pricing` ON in staging, and whether the next thing is another extra or Phase 5.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.6.0` (the student):
