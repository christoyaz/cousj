# b14b-text-chips

Time and campus name chips on the maps, as text layers (design 07 §6.4).

## CHANGELOG

### Added

- B14b: campus names on Home's map, and the stop times and "CST by 07:55" on the driver's trip-day map.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B14b | Cloud thread (Claude Sonnet): the map chips as text layers, without code. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B14b | Decided by the coordinator (technical): the chips are MapLibre text layers in the map's own Noto Sans, not images in the phone's font drawn by a native module; one stretched chip image gives the white pill, and MapLibre chooses the side, so `chipPlacement.ts` is not needed. | 07 §6.4          |
| Wed 23 Dec 2026 | B14b | Decided by the coordinator (technical): the stretched chip image gives rounder ends on a long text than a true pill; accepted. Time chips may overlap (they are always drawn); a campus name still gives way.                                                                      | 07 §6.4          |
