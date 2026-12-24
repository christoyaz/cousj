# X5 · Emergency: design pass (B78)

Written Thu 24 Dec 2026, after B79 was built on two branches that are not on `main` yet: `step/b79-emergency-db`
(`d269e16e`) and `step/b79-emergency-screen` (`ccec452b`). This pass re-checks the frame M50 against what was built,
records where the build differs from the design, and lists only what is missing. It does not restate 05 M50,
03 §4.7 or 08 §23; where this page and they disagree, the higher document wins until the difference below is
accepted. Status: **not signed**; the student signs B78 (see "For the student").

## What the build does

- One page, `app/(public)/emergency.tsx`: Police 112, Red Cross 140, Civil Defence 125 (`tel:` links), Share trip
  details (the OS share sheet, text only) and "CoUSJ does not monitor trips. In danger, call 112."
- `get_trip_share_card` gives the text to share to the driver, or to a passenger with a confirmed or boarded seat, of
  a scheduled, boarding or running trip, and never across a block. The numbers are the `urgence.numbers` setting
  (server rules: 112 first, at most 8, an https source and a real "checked on" date for each).
- Everything is off behind `features.urgence`.

## Where the build differs from the design

Already settled, only stale lines in 05 (fix them when B79 lands, nothing to sign): M50 is a full page (S0-127),
not the "modal" of the route tables and M50's Route line; Emergency is the red icon button (S0-113b), not M36's
"(text label)"; Emergency shows only while its flag is on (S0-82).

| Design                                        | Built                                                                 | Verdict                                             |
| --------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------- |
| Offline: the screen works in airplane mode    | Only once the flag has been read on this phone                        | Accept: no new anonymous read for one flag          |
| Share text names the car (X1)                 | No car yet                                                            | Right: B57 (X1) adds it to the card and sentence    |
| One passenger sentence (M50)                  | A driver's text gives departure time and area and passengers' names   | Right: S0-34; a driver has no single pickup         |
| DS-X5-1: share sheet "works in airplane mode" | Calls work offline; Share reads the server each time and fails there  | Fix in build part 3                                 |
| 03 TR-7: accident or emergency opens M50      | Not built (`interrupt-trip.ts` waits for the flag)                    | Missing: build part 3                               |

The wording review B79 asks for is recorded in the screen branch's note (`docs/notes/b79-emergency-screen.md`).

**No report button on M50.** The server accepts `report_source = urgence` once the flag is on and the console filters
by it (06 CON-X5), but no board draws a button, so nothing in the app files such a report. B79's scope names the
source, so whether that is enough is the student's call (X5-c).

## What is missing

1. Interrupt trip with `accident` or `emergency` must open M50 while the flag is on.
2. Share in airplane mode: read the card when the trip page shows the button and keep it in memory only (nothing with
   names is written to the phone). M50 shares that copy when the read fails.
3. `features.urgence` cannot be turned on: its registry row is `editable = false` (06 §9.10: the step's own migration
   changes it).
4. Strings: `console.settings.group.urgence` ("Emergency numbers") and `settings.urgence.numbers.help`. If
   `step/b45-settings-help` has landed, its `settings.features.urgence.help` ("cannot be changed here") must change
   with part 4.
5. `e5-01`, a device run and the iOS simulator run.
6. Guide and technical-docs text, the clip and the gate record (B80).

## Build parts, in order

1. **Land the database piece** (`step/b79-emergency-db`, about 450 lines, built). Update from `main`: conflicts in
   `security/splinter-allow.yaml` and `docs/generated/rpc-catalogue.md` (regenerate), and `20261225300000` is taken
   on `main`, so renumber. Waits for: the stale-copy check on the landing list. Critical.
2. **Land the screen** (`step/b79-emergency-screen`, about 1,000 lines without its old migration copy, built and
   reviewed as one piece). Drop `20261223070000`. `TripRoute.tsx` and `TripDayRoute.tsx` conflict because `main`
   reworked them: place the button again and re-run its T-60 window tests. Waits for: part 1; a fresh critique.
3. **Interrupt link and offline share** (about 150 lines): `features/trip/screens/InterruptTripHost.tsx`,
   `interrupt-trip.ts`, `features/emergency/` (the in-memory card), their tests. Waits for: part 2.
4. **Let the flag be turned on** (about 60 lines, critical): one migration setting `editable = true` for
   `features.urgence`, value still `false`; the two strings in `packages/i18n/en.json`. Two tests on `main` assert
   the old state and change like they did for live location: in `10-private-helpers.test.sql` leave `urgence` out of
   the "not editable" row check and assert it is `false` and editable; in `74-live-switch-on.test.sql` expect exactly
   `live_location` and `urgence` in the on-or-editable list, with `urgence` still `false`. Waits for: parts 2 and 3,
   so no flag can be turned on before its feature exists.
5. **`e5-01`** (about 80 lines): `e2e/maestro/safety/e5-01.yaml` (the folder is already listed in `config.yaml`; 05
   §19.2 names `e5/emergency.yaml`, so correct that row). The flow needs the flag on in the local stack, set by its
   setup step. Android dialer and share sheet, airplane mode; the iOS "Call 112 from your phone" alert needs the
   `ios-lane` run. Waits for: parts 1 to 4 and an emulator or phone session.
6. **Mini-gate G-X5 (B80)** (about 150 lines, `docs/**`, `evidence/**`): core suite green, the grouped dependency pass
   `deps/g-x5`, docs, clip, remaining-work note, the flag on in staging. Waits for: part 5 and the student's yes, the
   next-extra choice and the `v0.8.0` tag, which are the student's.

## For the student (one batch with the other board checks)

- X5-a: the Emergency button appears only after the phone has read the flag once, and the share text has no car until
  X1. Recommended: accept both.
- X5-b: demo scene DS-X5-1 shows the car and plate, which need X1 (B57). If X1 slipped, the scene would need a
  change. Recommended: leave the script as it is.
- X5-c: nothing on the Emergency screen files a report, so the console's "Urgence screen" source stays empty.
  Recommended: keep the screen as drawn; reports about a trip are filed where they are today.
