# b14-map-faults

Two faults of Home's map, found by reading it against the design, each with a test.

Notes as built:

- Home ignores a last position more than 0.5° (some 50 km) from every campus: one frame could not show both, so every campus is framed (04 §4.5).
- After an offline start, the campus points and the map settings are read again when the connection comes back. A map opened offline still gets settings already read, and still says "Map unavailable" when there are none.
- Not checked on a device.

## CHANGELOG

### Fixed

- B14: Home frames the campuses for a member abroad, and draws the map once back online.

## AI-USAGE

| Date            | Step | What was done                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B14  | Cloud thread (Claude Sonnet): checked the maps, fixed two faults, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                   | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B14 | Decided by Claude: a last known position more than 0.5° from its nearest campus does not frame Home's map. | 04 §4.5          |
