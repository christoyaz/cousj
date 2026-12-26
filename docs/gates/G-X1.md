# Gate G-X1: profile photo and car details (B60)

> Sources: `docs/design/BUILD-STEPS.md` B60, design 09 §10 (card B60) and §10.2; `docs/gates/README.md`. Written at: B60. Drafted Sat 26 Dec 2026 against the branch of this record, by content. No test was re-run for this draft: GREEN rests on the CI run of the pull request that landed the work.

**This is a draft. The gate has not passed.** The gate is taken in order after G-Q (B55); part of X1's code was built ahead of it. The profile photo (B58) is not built, so the gate cannot pass yet.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are in the repository, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## The card's checks

| #   | Check (B60)                                              | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | -------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The photo and the car appear only in ride contexts       | OPEN  | Photo: not built (B58). Car: CODE. pgTAP `90-vehicle-delete-trip-car` (who gets a trip's car and plate), `88-vehicles` and `88-vehicle-rpcs` (the tables and the owner's calls), `99-share-card-car` (the full plate on the driver's and a confirmed passenger's share card) and `99-console-vehicles` (the console's masked plate); the app shows it on the trip page, trip day, the driver's card and the emergency share details, and on no search row (review-log X1-11). The share details' car comes with this branch. Not seen on a device. |
| 2   | Core suite green                                         | OPEN  | The core phone flows have no green full run (G-Q line 1).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 3   | `features.vehicles` ON in staging                        | OPEN  | Off, and not editable: no migration opens the switch yet. Turned on only after B57 and the photo (B58) both pass (review-log X1-12). Also waits for a privacy notice version that names cars (the current demo text says the app has no car details: legal text, the student) and for the model seed (review-log X1-14: the source downloads are not reachable from cloud sessions).                                                                                                                                                               |
| 4   | UG, TD and SD sections                                   | OPEN  | TD 11 and FS-26 describe the cars as built. UG chapter 06 has its table row only; SD has one row for members' cars. FS-26's permissions and data tables are still `TODO(docs)`.                                                                                                                                                                                                                                                                                                                                                                    |
| 5   | Clip                                                     | OPEN  | Needs a phone or an emulator. The flow `e1-01` (`e1/photo-and-car.yaml`, design 05) is not written.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 6   | Remaining-work note and the next-extra-or-Phase-5 choice | OPEN  | Note below; the choice is the student's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## Remaining work (informational)

- B58: photo upload, the photo link and M45.
- B59: photo removal in the console and photos in report evidence (both wait for B58). The vehicle review queue comes with X3.
- The model seed; a way to turn `features.vehicles` on; the privacy notice version.
- Write `e1-01` and run it; the M46 and M47 boards from the built screens with `X` plates (review-log X1-13).
- The console's `vehicles.spec` (design 06) is not written.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.4.0` (the student):
