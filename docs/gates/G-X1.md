# Gate G-X1: profile photo and car details (B60)

> Sources: `docs/design/BUILD-STEPS.md` B56–B60, design 09 §10.2 and §10.8 (card B60), design 08 §6.9, §23 and §23.1, design review-log X1-1 to X1-14; `docs/gates/README.md`. Written at: B60. Drafted Sat 26 Dec 2026; refreshed Sun 27 Dec 2026 against `main` at `e8edbf749`, by content; the rows on photo removal, report photos and docs updated Mon 28 Dec. No test was re-run for this draft: GREEN rests on the CI run of the pull request that landed the work.

**This is a draft. The gate has not passed.** The server side of the car and of the photo is largely on `main`; the app has no photo screen. `features.vehicles` (the car) and `features.photos` (the photo; review-log X1-12 as amended) are off.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What the gate asks

- **Card B60** (09 §10.8): the photo and the car appear only in ride contexts (search results, requests and invites, the trip page, chat); the core suite green; `features.vehicles` and `features.photos` ON in staging; the UG, TD and SD sections; a clip; the remaining-work note and the next-extra-or-Phase-5 choice. Tag `v0.4.0`.
- **Order** (09 §10.2 and §10.8): G-Q ([G-Q.md](G-Q.md)) is passed before any extra starts, and the gates are taken in order, G-X1 first. Some code was built ahead of the gates.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **The student's answer of Sun 27 Dec** (about 20:10): once the core is solid, extras may go on, on staging only, even with some lines here open. The open lines stay written here and are not ticked; a real fault still blocks a switch. Cars go on before photos; their switches are separate (`features.vehicles`, `features.photos`).
- **Dependency pass** (S0-163, 09 §10): the grouped pass `deps/g-x1`, recorded in `evidence/deps/g-x1.md`, is merged before the gate.
- **Flag:** off until this gate passes (`CLAUDE.md`). The plan of 27 Dec (pull request #1307, open when this was written) also keeps every extra off on staging until the test sessions of Tue 29 and Wed 30 Dec are over, and puts car and photo third in the order of switching on from Thu 31 Dec, only if the core is green. That order does not replace this gate.

## The card's checks

| #   | Check                                                    | State | Evidence or what it waits for                                                                                                                               |
| --- | -------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | G-Q passed; `deps/g-x1` merged                           | OPEN  | G-Q is a draft. No `evidence/deps/g-x1.md`.                                                                                                                 |
| 1   | The photo and the car appear only in ride contexts       | OPEN  | Server rules are GREEN (below). Car in the app: CODE. Photo in the app: not built, so this cannot be shown.                                                 |
| 2   | Core suite green                                         | OPEN  | One full `core` run passed on `main` at `ed90a59ca` (below). It is not a run of the gate's commit, and it ran with the flag off.                            |
| 3   | `features.vehicles` and `features.photos` ON in staging  | OPEN  | Both off. Since Mon 28 Dec an admin can switch the cars on (`20261225367400`); photos stay not editable. Cars wait for the privacy notice and the go-ahead. |
| 4   | UG, TD, SD (and FS) sections                             | OPEN  | Parts only (table below).                                                                                                                                   |
| 5   | Clip                                                     | OPEN  | `e1-01` (`e1/photo-and-car.yaml`, design 05 §19.2) holds the car part only, never run. No run shows the car or the photo.                                   |
| 6   | Remaining-work note and the next-extra-or-Phase-5 choice | OPEN  | Note below; the choice is the student's.                                                                                                                    |

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                                                                                                                                                                    |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                                                                                                                                                                       |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                                                                                                                                                                  |
| testssl on staging                                               | GREEN | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread. **31 Dec:** [run 53035910133](https://github.com/christoyaz/cousj/actions/runs/53035910133) (hand-started, `main` at `e3b517520`): grade A+ with no HIGH or CRITICAL finding (lower ones are not counted) on the staging console, API, sign-in and tiles names. |
| Attack script (`security/demo-attacks.sh`)                       | OPEN  | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT. It must be run again on the gate's commit. It has no photo or car case. Who: a thread.                                                                                                              |
| TalkBack pass                                                    | OPEN  | No record, for M45, M46 and M47. Who: the phone session.                                                                                                                                                                                                                                                                                        |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                                                                                                                                                                     |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session.                                                                                                                                         |

## Already proven

pgTAP, Deno and component tests run in CI on the pull request that landed each piece. None of this was seen on a phone, a simulator or staging.

| What                                                                                                                            | Mark  | Proof                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B56: design pass                                                                                                                | GREEN | Signed by Claude under the student's delegation, Tue 15 Dec (`docs/design/review-log.md`, X1); `docs/steps-status.yaml` reads done                                          |
| Car tables and owner calls                                                                                                      | GREEN | `88-vehicles`, `88-vehicle-rpcs`, `89-vehicle-categories`, `91-publish-car`, `93-update-car`                                                                                |
| Who gets a trip's car and plate; masked plate on the console; full plate on the driver's and a confirmed passenger's share card | GREEN | `90-vehicle-delete-trip-car`, `99-console-vehicles`, `99-share-card-car`; `tools/pentest/bopla/pt-bopla.int.test.ts` (PT-BOPLA-04, `proven` in `security/pt-coverage.yaml`) |
| App: My cars, car form, car at publish and on Edit trip, car on the trip page, trip day and emergency share                     | CODE  | `apps/mobile/src/features/vehicles/__tests__/`; #1201 (share text)                                                                                                          |
| Model seed built and loaded (2026 models only)                                                                                  | CODE  | `tools/data/build-vehicle-models.test.ts`, `supabase/seed/vehicle_models.csv`                                                                                               |
| Photo bucket, removal queue and clean-up                                                                                        | GREEN | `91-avatar`, `92-photo-sweep`; #1250                                                                                                                                        |
| Photo upload with metadata stripped                                                                                             | GREEN | `supabase/functions/media-upload/upload.test.ts`, `handler.test.ts`; #1282                                                                                                  |
| Who may get a 10-minute photo link                                                                                              | GREEN | `93-photo-read`, `supabase/functions/get-media-url/media-url.test.ts`; #1297                                                                                                |
| Console: vehicle block on the member page                                                                                       | CODE  | `99-console-vehicles`, console component tests                                                                                                                              |
| Core flows on the emulator, `main` at `ed90a59ca`, Sun 27 Dec (`a11y/font-scale-2` passed on its retry)                         | GREEN | [run 52065457734](https://github.com/christoyaz/cousj/actions/runs/52065457734)                                                                                             |

Since the table above: moderator removal of a photo (#1306), a report keeping the photo (#1367), the staff read of it (#1371) and the report page's Show and Remove photo (#1375) landed.

## Missing, and who supplies it

| #   | Item                                                                                                                                                                                       | Who                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| 1   | M45, the photo sheet, and the calls to `media-upload` and `get-media-url` in the app. It needs a system photo picker: a new dependency, so an ADR, a licence line and a cost row           | a thread                                        |
| 2   | `has_photo` in `search_trips` (review-log X1-9) and the photo on `Avatar` in every ride context (X1-11)                                                                                    | a thread                                        |
| 3   | Check B58's "report category for photos": `report_category` has none                                                                                                                       | a thread                                        |
| 4   | Playwright and axe for the console part; the `vehicles.spec` question (design 06)                                                                                                          | a thread                                        |
| 5   | A loader for the model seed, run on staging by the deploy path                                                                                                                             | DONE                                            |
| 6   | PT-STO-01 to 03 (list the bucket, fetch without a link, upload a JPEG with GPS and check none stays), and their rows in `security/pt-coverage.yaml`; the upload through the test WAF (B58) | a thread                                        |
| 7   | A migration that makes `features.vehicles` editable, with its pgTAP                                                                                                                        | DONE                                            |
| 8   | `e1-01`: the car part run on the emulator (written); the photo part written and run; DS-X1-1's seed                                                                                        | a thread                                        |
| 9   | The M46 and M47 boards from the built screens, with `X` plates (X1-13)                                                                                                                     | a thread                                        |
| 10  | Docs (table below)                                                                                                                                                                         | a thread                                        |
| 11  | A way to run the `core` suite with the flag on, and that run green                                                                                                                         | a thread                                        |
| 12  | The attack script's run on the gate's commit (it has no photo or car case)                                                                                                                 | a thread                                        |
| 13  | TalkBack on M45, M46 and M47                                                                                                                                                               | the phone session                               |
| 14  | `deps/g-x1` and its record                                                                                                                                                                 | a thread                                        |
| 15  | The privacy notice draft (version 5, with ratings), then its publication migration                                                                                                         | a thread drafts; the student approves the words |
| 16  | The backup period the photo paragraph waits on (the decision of Thu 24 Dec, B58): confirm it                                                                                               | the student                                     |
| 17  | The photo and the car seen on a phone: picker, upload, ride contexts                                                                                                                       | the phone session                               |
| 18  | When the flag goes on, within the plan's order; the flag turned on in staging                                                                                                              | the PC manager, with the student's yes          |
| 19  | G-Q passed; this gate's decision and tag                                                                                                                                                   | the student                                     |

## Privacy notice wording

The published demo notice (`privacy@v4`) says: "The app has no profile photo, car details, ratings or payments today", and lists "your photos" under what is not asked for. Both must change before the flag goes on. On Thu 24 Dec the student agreed that photos go ahead with "the drafted privacy-notice paragraph" and no consent switch, published only once all it promises is built and tested; this draft did not find that paragraph's text in the repository.

**Proposed lines, not approved** (the version 5 draft for the student replaces them):

> **Profile photo (optional).** If you add one, members who share a ride with you, members who can find your trip in search, and moderators handling a report about you can see it. Location and camera details are removed from the file before it is stored. You can replace or remove it at any time.
>
> **Car (optional, drivers).** Make, model, year, colour and plate, for up to three cars. Members who can open your trip see the model and colour. The full plate is shown to you and to a passenger with a confirmed seat, until one hour after the trip, and is in the trip details either of you chooses to share. Moderators and administrators see a masked plate. A car you remove is kept for 12 months and then deleted; deleting your account deletes your cars.

The moderator's view of a photo is built (#1371, #1375), switched off.

The in-app line `photo.explainer` (08 §20.8) says the photo is "shown only to members in a ride with you". Search results show it too (X1-9), so that line needs the same change.

## Security controls and docs

| Item                                                                                                                       | State                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 08 §23 X1: `media-upload` strips metadata; private bucket; signed links; no plate until acceptance; plate column privilege | Built and tested (above). PT-STO-01 to 03 are not written; the plate's matrix row and PT-BOPLA-04 are in place.                                                                                                                                                             |
| 08 §23.1 checklist and two review rounds                                                                                   | Per landing pull request (`CLAUDE.md`); not re-read for this draft.                                                                                                                                                                                                         |
| `security/demo-attacks.sh`                                                                                                 | [26 Dec run](../../evidence/security/b50-2026-12-26.md) on the local stack at `145ed6cc6`: every attempt refused, 2 wallet cases NOT BUILT; to be run again on the gate's commit. It has no photo or car case (none is in design 08 §25.7's list; the SEC clip needs none). |
| FS-26                                                                                                                      | Says what is built and switched off; its permissions and data tables are generated (Thu 31 Dec).                                                                                                                                                                            |
| UG chapter 06                                                                                                              | Section 6.1 covers the car, switched off. Screenshots are owed.                                                                                                                                                                                                             |
| TD 11                                                                                                                      | X1 brought up to date Mon 28 Dec.                                                                                                                                                                                                                                           |
| SD                                                                                                                         | Chapter 07 names the `avatars` bucket. Chapter 05 has no row for who may see a photo.                                                                                                                                                                                       |
| DG                                                                                                                         | DG 12 section 9 names the media functions, the sweep and the model list (loaded since Mon 28 Dec).                                                                                                                                                                          |

## Remaining work (informational)

- Left for X1: the photo screen and its ride contexts, the flow, the docs. (The model seed is loaded and the car switch can be turned since Mon 28 Dec.)
- Left after X1: the other gates and B98–B114, against the submission of Thu 14 Jan 2027. The vehicle review queue (C13) is built (#1344).

## What the student would sign

That photo and car show only in ride contexts, that the core suite is green with the flag on, the privacy notice version that names them, `features.vehicles` and `features.photos` ON in staging, and whether the next thing is another extra or Phase 5.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.4.0` (the student):

## Correction, Sat 2 Jan 2027

The lines above that say photos "stay not editable" and "Photo in the app: not built" are out of date on the photo's
app branch: the app has the photo screen and shows photos on ride screens (`features/photo`), and
`20261225369400` makes `features.photos` editable. It stays off. Nothing of this is proven on a phone or an emulator
yet, and the privacy notice must change first.
