# b14b-text-chips

Time and campus name chips on the maps, as text layers (design 07 §6.4).

## CHANGELOG

### Added

- B14b: campus names on Home's map and the passenger's trip-day map; on the driver's trip-day map the stop times (with the riders' short names at pickups) and "CST by 07:55".

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B14b | Cloud thread (Claude Sonnet): the map chips as text layers, without code. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B14b | Decided by the coordinator (technical): the chips are MapLibre text layers in the map's own Noto Sans, not images in the phone's font drawn by a native module; one stretched chip image gives the white pill, and MapLibre chooses the side (a campus name: below or beside its pin, never above, where the pin's block is), so `chipPlacement.ts` is not needed. | 07 §6.4          |
| Wed 23 Dec 2026 | B14b | Decided by the coordinator (technical): the stretched chip image gives rounder ends on a long text than a true pill; accepted. Time chips may overlap (they are always drawn); a campus name still gives way.                                                                                                                                                      | 07 §6.4          |
| Fri 25 Dec 2026 | B14b | Claude decided: the driver's pickup chips name who boards there ("Maya K. · 07:44", S0-34); a drop-off chip has its time only, since the trip read does not say whose drop-off it is. The passenger's own map time chips are still to build.                                                                                                                       | 07 §5.3, §6.4    |
