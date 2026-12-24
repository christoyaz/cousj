# b36-driver-rider-rows

B36, S0-110 ("→ M35"): the driver's trip page (M26) named no rider, so a rider's person card could not be opened from it.
Each seat with a rider is now a person row under the "Passengers" header (the full name, the Verified mark only when
true), a button to the card M35 (`/person/[userId]`) through `onOpenRider`, plain text without it. A confirmed rider's red
Remove row (step b36-remove-passenger) sits right under its rider. Under the name, a line says the stop ("Pickup 07:41 ·
Stop one"; from a campus a "Drop-off 17:52 · Stop two") when the trip still has that stop with a planned time (05 M26
S0-110). The rider's stop number of S0-110 is not shown: the line names the stop and its time, and the map carries the
numbers. The sheet scrolls and never grows under the status bar and the Back button, so a full car with a request
waiting stays usable in landscape (05 §1.2; not measured on a device).

## CHANGELOG

### Added

- B36: the driver's trip page lists each rider by name and opens their card.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): rider rows on M26 that open the person card (M35). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                             | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (technical): the rider rows reuse PersonRow and the `/person/[userId]` route; the seat read model holds no cancelled booking, so none is filtered. | 05 M26           |
