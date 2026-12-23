# ds07-seat-code-state

DS-07 (B38): the driver's seats say whether the pickup code can still board them, so a seat the passenger marked on
board keeps its code field in the peek. Notes as built: the migration `20261222080000_b38_seat_code_state.sql` only
adds the key `code_state` to the driver's seats in `get_trip` (open, used, locked or null; never the code or the tries);
`private.pickup_codes` is read without making a row. The mobile peek (`driverDay`) holds a boarded seat whose
`code_state` is `open`, shows the code field with « Not now » and no I'm here or Absent, and shows « Picked up without
code » at once for a waiting seat whose code is `locked` (it used to wait for the first wrong try after a restart).
The passenger's « I'm on board » tap stays (BK-5, 16 Dec). Not changed: a driver's « Picked up without code » on a seat
the passenger already boarded changes nothing on the server (`mark_boarded` returns the boarded seat), so that seat
leaves the peek only when its code is used or locked (the fifth wrong code frees the peek at once, on the app's own
count), or with « Not now ». A wrong-code or closed-code notice goes when the peek moves on to another passenger.

## CHANGELOG

### Fixed

- B38: a seat the passenger marked on board keeps the driver's pickup-code field (`get_trip` seats gain `code_state`), so
  that passenger can still earn the Verified mark; « Picked up without code » shows at once after an app restart.

## AI-USAGE

| Date            | Step | What was done                                                                                                    |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): `code_state` on the driver's seats and the peek that keeps the code field (DS-07). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Tue 22 Dec 2026 | B38 | Decided by Claude (technical): the owed gap of PR 638 (a seat the passenger tapped aboard leaves the driver's peek, so its code cannot be typed and the passenger never earns the mark) is fixed with one key on the driver's seats, `code_state` (open, used, locked, null), not a new RPC: `get_trip` already gives the driver `seats`. A seat the passenger boarded stays in the peek only while its code is open, and the driver can leave it with « Not now » (client state), so the next stop never waits for a code nobody types. The « I'm on board » tap stays. | 02 §7.1; 05 M36  |
