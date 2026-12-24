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

## Where the build differs from the design, and why

| Design                                        | Built                                                                                         | Why                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| M50 is a modal                                | A normal page with a back arrow                                                                 | No route opens as a modal yet; one page should not differ           |
| M36 header has an "Emergency" text label      | The red icon button on M26 and M36, from T-60 until the wrap-up                                 | S0-113b replaced the label                                          |
| Reachable from M10 and before sign-in, always | Shown only after the flag has been read on this phone; a fresh, signed-out install has no entry | The flag is a member setting; the last answer is kept for offline   |
| Share text names the car (X1)                 | No car yet                                                                                      | X1 is built after X5; B57 adds the car to the card and the sentence |
| One passenger sentence                        | A driver's text gives departure time and area, and the passengers' full names                   | S0-34; a driver has no single pickup                                |

All five are accepted by this pass. When B79 lands, 05 M50 and M36 get one "as built" line each if the branches
have not already added it (05 M50 has one on the screen branch).

**Not built on purpose:** a "Report" button on M50. The server already accepts `report_source = urgence` once the
flag is on, and the console already filters by it (06 CON-X5), but no board draws the button and adding one changes
a screen. Reports about a trip stay in M62.

## What is missing

1. `features.urgence` cannot be turned on: its registry row is `editable = false` and no branch changes it (06 §9.10:
   the step's own migration does).
2. The console lists `urgence.numbers` on App settings already, under the raw group name "urgence". It needs the
   string `console.settings.group.urgence` ("Emergency numbers").
3. `e5-01` (Android dialer intent for 112, share sheet, airplane mode; the iOS dialer fallback) is not written.
4. No device or iOS run yet.
5. The guide and technical-docs text, the clip and the gate record (B80).

## Build parts, in order

| Part | What                                  | Files                                                                                                                       | Size (changed lines) | Waits for                                                                                              |
| ---- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| 1    | Land the database piece               | `step/b79-emergency-db` as it is; renumber its migration after `main`'s newest                                                | about 450 (built)    | The stale-copy check on the landing list                                                               |
| 2    | Land the screen                       | `step/b79-emergency-screen`; drop its older copy of the B79 migration (`20261223070000`) and keep the landed one             | about 1,100 (built)  | Part 1; a fresh critique after the update                                                              |
| 3    | Let the flag be turned on, and label  | one migration setting `editable = true`, its pgTAP line, `packages/i18n/en.json`, `docs/notes/`                               | about 50             | Part 1. Critical (migration)                                                                           |
| 4    | `e5-01`                               | `e2e/maestro/urgence/e5-01.yaml`, the suite list                                                                              | about 80             | Parts 2 and 3, and an emulator or phone session                                                        |
| 5    | Mini-gate G-X5 (B80)                  | `docs/**`, `evidence/**`, the clip                                                                                            | about 150            | Part 4, the grouped dependency pass `deps/g-x5`, and the student's yes to turn the flag on in staging |

Part 2 is over 600 lines but was reviewed as one piece; it is not worth splitting now.

## For the student (one batch with the other board checks)

- X5-a: accept the four visible differences above (page instead of modal, icon button, hidden until the flag has
  been read, no car until X1). Recommended: accept.
- X5-b: demo scene DS-X5-1 shows the car and plate, which need X1 (B57). If X1 slipped, the scene would need a
  change, which is the student's to decide. Recommended: leave the script as it is.
