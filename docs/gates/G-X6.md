# Gate G-X6: the wallet in « MODE TEST » (B88)

> Sources: `docs/design/BUILD-STEPS.md` B81–B88, design 09 §10.2 and §10.8 (card B88), design 08 §10, §23, §23.1, §25.4 and §25.7, design 03 §3.19; `docs/gates/README.md`. Written at: B88. Drafted Sun 27 Dec 2026 against `main` at `e8edbf749`, by content; brought up to date Mon 28 Dec at `b81d75b08`. No test was re-run for this draft: GREEN rests on the CI run of the pull request that landed the work.

**This is a draft. The gate has not passed.** The database has a test ledger, holds, the pay and return job and the money rules, switched off. The app has the wallet screens, opened by a Wallet row on Profile, and the server has the admin's switch, which the console's Wallet page can turn off; there is no MockWallet provider. Every amount is pretend money.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What the gate asks

- **Card B88** (09 §10.8): PT-WAL-01 to 06; the attack script's wallet attempts refused; the core suite green; `features.wallet` and `wallet.enabled` ON **in staging only**; the dossier's money chapter; the partner go-live checklist in the DG; a clip; the remaining-work note and the next-extra-or-Phase-5 choice. Tag `v0.9.0`.
- **Order** (09 §10.2 and §10.8): G-Q ([G-Q.md](G-Q.md)) is passed before any extra starts, and the gates are taken in order, so G-X1 to G-X5 come first.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **Dependency pass** (S0-163): `deps/g-x6`, recorded in `evidence/deps/g-x6.md`, merged before the gate.
- **Flag:** off until this gate passes (`CLAUDE.md`). Money is integer minor units in an append-only double-entry ledger, MockWallet only, « MODE TEST » on every wallet screen and console page, no card field, never a USJ-held balance.
- **Order of building** (the student, Sat 26 Dec; the plan of 27 Dec, pull request #1307, open when this was written): the small wallet first (**balance, hold, pay, refund, history**), then top-up and withdrawal only if time allows, then instant booking. If the seat price is not fully on `main` by Sat 2 Jan, price and wallet stay off ([G-X3](G-X3.md)). The wallet is switched on last, from Thu 31 Dec, only if the core is green.

Card B88 names PT-WAL-01 to 06, webhooks and the whole console. A small wallet alone does not meet it: whether this gate may pass with top-up and withdrawal left out is a cut of scope, which is the student's.

## The small wallet

| Part    | On `main`                                                                                                                                              | Left                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Balance | The ledger and accounts (#1259); each demo member gets US$20.00 the first time (#1277); the member's read (#1298) and the Wallet screen (#1330, #1332) | A Wallet row on Profile opens it (#1394)                                                                                                 |
| Hold    | A booking sets the price aside; a short balance refuses it with `insufficient_funds` (#1285); the Held amounts screen (#1332)                          | Weekly renewals pay nothing                                                                                                              |
| Pay     | The job `release-due` pays the driver after the arrival and the contest window (#1285)                                                                 | A trip to campus pays no sooner than 15 minutes after its arrival; no wording                                                            |
| Refund  | A cancel returns the hold; late cancel, no-show and late arrival rules (#1291); the kill switch returns every open hold (#1277)                        | A late half share is journalled as `release`; contests over held money should be an admin's only (both owed before the switch, B85 note) |
| History | The ledger records every move; the member's read (#1298) and the History screen (#1360)                                                                |                                                                                                                                          |

## The card's checks

| #   | Check                                                    | State | Evidence or what it waits for                                                                                                                                                                                                                                                    |
| --- | -------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | G-Q and the earlier gates passed; `deps/g-x6` merged     | OPEN  | None passed. No `evidence/deps/g-x6.md`.                                                                                                                                                                                                                                         |
| 1   | PT-WAL-01 to 06                                          | OPEN  | No test under `tools/pentest/` and no register row; `110-wallet-ledger` covers part of PT-WAL-01. 03 and 04 need the events of B83.                                                                                                                                              |
| 2   | The attack script's wallet attempts refused              | OPEN  | `wallet-replay` and `double-spend` are listed as not built (`tools/security/demo-attacks.ts`; [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT). To be run again on the gate's commit. |
| 3   | Core suite green                                         | OPEN  | One full `core` run passed on `main` at `ed90a59ca` ([run 52065457734](https://github.com/christoyaz/cousj/actions/runs/52065457734)), with the flag off and before the gate's commit.                                                                                           |
| 4   | `features.wallet` and `wallet.enabled` ON in staging     | OPEN  | Both off. The kill switch (#1338) sets `wallet.enabled`; no migration makes `features.wallet` editable.                                                                                                                                                                          |
| 5   | The dossier's money chapter                              | OPEN  | SD 11 describes what is built; it is completed at the gate (B88) and at B106.                                                                                                                                                                                                    |
| 6   | The partner go-live checklist in the DG                  | CODE  | DG 12 §6 keeps `features.wallet` off in production; to be completed with the built wallet.                                                                                                                                                                                       |
| 7   | Clip                                                     | OPEN  | `e6-01` to `e6-03` are not written.                                                                                                                                                                                                                                              |
| 8   | Remaining-work note and the next-extra-or-Phase-5 choice | OPEN  | Note below; the choice is the student's.                                                                                                                                                                                                                                         |

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                                                                                                                                                                    |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                                                                                                                                                                       |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                                                                                                                                                                  |
| testssl on staging                                               | GREEN | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread. **31 Dec:** [run 53035910133](https://github.com/christoyaz/cousj/actions/runs/53035910133) (hand-started, `main` at `e3b517520`): grade A+ with no HIGH or CRITICAL finding (lower ones are not counted) on the staging console, API, sign-in and tiles names. |
| Attack script (`security/demo-attacks.sh`)                       | OPEN  | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT. It must be run again on the gate's commit. Its wallet cases are NOT BUILT. Who: a thread.                                                                                                           |
| TalkBack pass                                                    | OPEN  | No record, for M51 to M56b. Who: the phone session.                                                                                                                                                                                                                                                                                             |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                                                                                                                                                                     |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session.                                                                                                                                         |

## Already proven

pgTAP runs in CI on the pull request that landed each piece. None of this was seen on a phone, a simulator or staging.

| What                                                                           | Mark  | Proof                                            |
| ------------------------------------------------------------------------------ | ----- | ------------------------------------------------ |
| Ledger: double entry, append-only, hash chain, no overdraft, closed to clients | GREEN | `110-wallet-ledger`; #1259                       |
| Holds, one settlement each, kill switch, closing when a member is deleted      | GREEN | `111-wallet-holds`, `112-wallet-deletion`; #1277 |
| Hold at booking; pay or return by the job; demo members only                   | GREEN | `113-wallet-hold-release`; #1285                 |
| Late cancel, no-show and late-arrival money rules                              | GREEN | `114-wallet-money-rules`; #1291                  |
| Member reads of the balance, holds and history                                 | GREEN | `115-wallet-reads`; #1298                        |
| The admin's switch, server only                                                | GREEN | `116-wallet-kill-switch`; #1338                  |

## Missing, and who supplies it

| #   | Item                                                                                                                              | Who                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 2   | Small wallet in the app: the Profile row that opens it, the amounts shown before a seat or a cancel, the wording each side reads  | a thread                               |
| 3   | The two money fixes owed before the switch (B85 note); weekly renewals (B84 note)                                                 | a thread                               |
| 4   | Owed from B82: the wallet in the member's data export and in the restore drill counts; the audit checkpoint of 08 §10.3 for money | a thread                               |
| 5   | A migration that makes `features.wallet` editable for staging only, with its pgTAP                                                | a thread                               |
| 6   | `wallet-replay` (needs B83's events) and `double-spend` built in the attack script; PT-WAL-01 to 06 with register rows            | a thread                               |
| 7   | B83: the MockWallet provider, signed events, top-up; B86: withdrawal with a fresh sign-in (only if time allows)                   | a thread                               |
| 8   | B87: console overview with the kill switch (the server call is on `main`), blocked releases, ledger explorer                      | a thread                               |
| 9   | `e6-01` to `e6-03` and `wallet.spec`, written and run on the emulator; the demo seed                                              | a thread                               |
| 10  | Docs (table below); `deps/g-x6`                                                                                                   | a thread                               |
| 11  | A way to run the `core` suite with the flags on, and that run green                                                               | a thread                               |
| 12  | The attack script's run on the gate's commit                                                                                      | a thread                               |
| 13  | TalkBack on M51 to M56b                                                                                                           | the phone session                      |
| 14  | Privacy notice lines and the wallet terms (`wallet_terms` legal text)                                                             | a thread drafts; the student approves  |
| 15  | Whether the gate may pass with the small wallet only                                                                              | the student                            |
| 16  | When the flags go on, in the plan's order; the flags in staging                                                                   | the PC manager, with the student's yes |
| 17  | The wallet screens seen on a phone, and the system-browser top-up if built                                                        | the phone session                      |
| 18  | B81's design pass signed (its hallway test is recorded as not done); the earlier gates; this gate's decision and tag              | the student                            |

## Privacy notice wording

`privacy@v4` says the app has no payments today and that no payment service receives data. Version 5 covers ratings, car and photo only, so the wallet needs a later version. **Proposed lines, not approved:**

> **Test wallet (« MODE TEST », demo members only).** The money is pretend: no real payment happens, and the app asks for no card or bank detail. We keep your test balance, the amounts set aside for seats, and each payment or return with its date and ride. Your driver or passenger sees what concerns the ride you share; administrators can read wallet history to settle a problem, and each reading is recorded. These records are kept for the period USJ's legal service sets before any real use; if you delete your account, your name is taken off them.

Before publishing, a thread checks each sentence against what is built. The first-screen text of 08 §20.8 (`wallet.test_mode`) and the draft strings say "TEST MODE", while `CLAUDE.md` says « MODE TEST »: one form has to be chosen.

## Security controls and docs

| Item                                                                                           | State                                                                                           |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 08 §23 X6: §10 in full, the second approval, the kill switch; T-WAL, PT-WAL; read line by line | Ledger, holds and kill switch are tested; the second approval, events and PT-WAL are not built. |
| 08 §23.1 checklist, two review rounds                                                          | Per landing pull request; not re-read for this draft.                                           |
| FS-31                                                                                          | Rules and states written; screens' flows completed at the gate.                                 |
| UG chapter 06                                                                                  | Section 6.6 written from the code; no screenshots.                                              |
| TD 11                                                                                          | X6 paragraph says what is built.                                                                |
| SD 11 and SD 00                                                                                | SD 11 describes what is built; SD 00 says partly built.                                         |
| DG 12 §6                                                                                       | Written: off in production, `mockwallet` profile refused.                                       |

## Remaining work (informational)

- Small wallet: items 2 to 6, then 9 to 14. Full gate: also items 7 and 8.
- After X6: X7 and B98–B114, against the submission of Thu 14 Jan 2027. Instant booking comes after the wallet.

## What the student would sign

That no real money can move, that the ledger balances and clients cannot write it, the wallet's privacy lines and terms, both wallet switches ON in staging only, any part left out, and whether the next thing is another extra or Phase 5.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.9.0` (the student):
