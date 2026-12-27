# X5 · Emergency: design pass (B78)

The opening below is the history of this pass; "Where it stands" says what is on `main` now.

Written Thu 24 Dec 2026, after B79 was built on two branches that are not on `main` yet: `step/b79-emergency-db`
(`d269e16e`) and `step/b79-emergency-screen` (`ccec452b`). This pass re-checks the frame M50 against what was built,
records where the build differs from the design, and lists only what is missing. It does not restate 05 M50,
03 §4.7 or 08 §23; where this page and they disagree, the higher document wins until the difference below is
accepted. Status: **accepted** Sat 26 Dec 2026 (see "Decided").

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
| Share text names the car (X1)                 | Built since: the car and plate, with `features.vehicles` on (off)     | Right: B57 (X1) added it to the card and sentence   |
| One passenger sentence (M50)                  | A driver's text gives departure time and area and passengers' names   | Right: S0-34; a driver has no single pickup         |
| DS-X5-1: share sheet "works in airplane mode" | Calls work offline; Share reads the server each time and fails there  | Built since (card held in memory)                   |
| 03 TR-7: accident or emergency opens M50      | Not built (`interrupt-trip.ts` waits for the flag)                    | Built since                                         |

The wording review B79 asks for is recorded in the screen branch's note (`docs/notes/b79-emergency-screen.md`).

**No report button on M50.** The server accepts `report_source = urgence` once the flag is on and the console filters
by it (06 CON-X5), but no board draws a button, so nothing in the app files such a report. B79's scope names the
source. Decided (X5-c, below): no button; a report is filed from the member's card or the chat, as for any ride.

## Where it stands (Sat 26 Dec 2026)

The build parts this pass listed are done: the database piece, the screen, the interrupt link, the offline share
(a card held in memory only) and the switch an admin can turn (value still off). `e5-01` is written
(`e2e/maestro/e5/emergency.yaml`) and passed on the Android emulator lane on Sat 26 Dec 2026, not yet on a phone or iOS. So of the table above, the rows marked "Built since" are built.
The car is in the text behind `features.vehicles` (#1201). Left: the device and iOS runs and the gate ([G-X5](../../gates/G-X5.md)).

## Decided (Sat 26 Dec 2026)

Decided by the PC manager under the student's delegation of 25 Dec (PR 1204), so the page is accepted.

- X5-a, yes: the Emergency button appears once the phone has read the flag; no new anonymous read.
- X5-b, yes: the demo script stays as it is; DS-X5-1 shows the car and plate when X1 is on.
- X5-c, yes: no report button on the Emergency screen. A report about a member is filed where it is for any ride,
  from the member's profile card or the chat (M42).

Switching X5 on, the gate sign-off and tag, the next privacy notice and the phone session stay the student's.
