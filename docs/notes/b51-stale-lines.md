# b51-stale-lines

Lines that no longer matched `main` (B51), and the log of the student's decisions of 26 Dec.

## CHANGELOG

### Changed

- B51: the documents say that account deletion screens, ratings and the audit log purge are built.

## AI-USAGE

| Date            | Step | What was done                                                                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B51  | Cloud thread (Claude Sonnet 5.6): corrected the account deletion and ratings lines in the docs.                                      |
| Sat 26 Dec 2026 | B51  | Same thread: logged the student's decisions of 26 Dec and the step notes they change.                                                |
| Sat 26 Dec 2026 | B51  | Same thread: the lines that said the audit log has no purge (#1198 built it), in the dossier, the TD, the deck and the answers bank. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B81 | Decided by the student: build the wallet (X6), in test mode: first paying for a seat (B82, then B84 and B85), then top-up, history, withdrawal and console (B83, B86, B87), and the full wallet preferred if time allows. This replaces the condition of Wed 30 Dec. Core work and faults on `main` go first, the feature stop stays Mon 4 Jan, and each piece must be safe to leave off. One thread starts B82 (ledger, provider, kill switch) now, switched off. The X6 hallway test is recorded as not done. | here             |
| Sat 26 Dec 2026 | B61 | Decided by the student: live traffic (X2) stays on the plan (B64, B66, B67). As the PC manager read them, Mapbox's and Google's terms do not allow our use, so there is no outside provider. The design page is to be rewritten around our own traffic; nothing is built until the student says yes to it.                                                                                                                                                                                                      | here             |
| Sat 26 Dec 2026 | B68 | Decided by the student: the X3 privacy text is approved as written and is published when X3 is switched on.                                                                                                                                                                                                                                                                                                                                                                                                     | here             |
| Sat 26 Dec 2026 | B43 | Decided by the student: publish the privacy notice corrections first, on staging, as its next version; then each extra's wording only when that extra is switched on.                                                                                                                                                                                                                                                                                                                                           | here             |
| Sat 26 Dec 2026 | B46 | Decided by the student: the console takes look B, the navy sidebar. The PC manager draws the remaining pages first.                                                                                                                                                                                                                                                                                                                                                                                             | here             |

## steps-status

```yaml
steps:
  B61:
    notes: 'Stays on the plan (26 Dec). Design to be rewritten around our own traffic; no building before the student says yes.'
  B64:
    notes: 'Stays on the plan (26 Dec). Waits for the yes to the new X2 design.'
  B66:
    notes: 'Stays on the plan (26 Dec). Waits for the yes to the new X2 design.'
  B67:
    notes: 'Stays on the plan (26 Dec). Waits for the yes to the new X2 design.'
  B81:
    notes: 'Design and boards on a branch; signature owed. Hallway test not done. No longer parked (26 Dec).'
```
