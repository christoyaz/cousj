# b38a-switch-on

B38a, the privacy kill switch `features.live_location` is turned on, as 03 §1.6 and 06 §9.10 have it since S0-58 (DS-07).

Notes as built:

- Migration `20261222100000_b38a_live_switch_on.sql` sets `value = true` and `editable = true` on the one row, in one statement; the version is not moved (the first console save names version 1), no function is re-created. The eleven other `features.*` rows stay false and not editable.
- `editable = true` is the point of the second column: `admin_update_settings` refuses a row that is not editable, so with the value alone no admin could stop sharing in an incident. The security review (Opus, by hand) named this the one medium condition. The turn-off path was already built and is now proven from the console call: `74-live-switch-on.test.sql` turns the flag off as an admin (MOD and members are refused, an old version is a conflict), the session ends `switched_off`, a new `start_live_session` is refused (`not_available`), and turning it on again revives nothing.
- What the flag opens, now for everyone: `start_live_session` (Start trip's sharing), the live topic joins and sends, `live.started` notices, and the `geofence` source of `report_arrival` (driver only, trip-level, `to_campus`, dwell capped). Staging gets all of it on the deploy that follows the merge; the demo seed needs no flag value (it is not a demo-profile value).
- Four tests assumed the old default and were changed to say the flag is on as shipped (`10-private-helpers`, `48-live-sessions` turns it off for its refusal cases, `52-live-ends`, the generated `start_live_session` matrix row: the fixtures' scheduled trip now answers `invalid_state` to its driver, `security/rpc-matrix.yaml`).
- PT-LIVE-01 to 04 pass on main (database tests 48, 49, 52, 56, 57; the live: cases of `tools/realtime/user-topic.int.test.ts` on a real local stack, with the flag on). PT-LIVE-06: `pr-checks` on main 770598e ran native-guard (the merged Android manifest) and Semgrep (the location guard) green. PT-LIVE-05 as written (a full Maestro trip, then a grep of the dump and every log) was NOT run: no device run exists. A stack-level stand-in was run once with an uncommitted copy of the live: cases that sent the distinctive position 33.9123, 35.4567 (the committed cases send 33.9, 35.4) through real Realtime: the first four decimals gave 0 hits in the logs of Realtime, Kong, Auth, Postgres and in a full data dump. The Maestro-trip run is still owed on staging.
- Owed (found by the review, low): signing out does not stop the driver's location task (`signOut` removes channels; the only `endLiveSharing` caller is the trip day route; GPS and the Android foreground service can run until the 2 h cap). The Profile and Restricted sign-out buttons call `signOutHere` (`restricted/queries.ts`), which only unregisters the push token and calls `auth.signOut`. Own PR: stop sharing first in every sign-out path.
- The Realtime int test's cleanup (`plantLiveSession().undo`) used to put the flag back to false; it now restores true, as shipped (a local `db:test` after `int:test` would otherwise fail, and sharing would stay off on that stack).
- Owed from the passenger live car (#644): live pickup range from `eta.stops`, "Sharing ended (time limit)", the car drawing with its heading, nothing seen on a device.

## CHANGELOG

### Added

- B38a: live sharing of the driver's position is on for trips, with the console's privacy switch able to turn it off at once.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38a | Cloud thread (Claude Sonnet): turned features.live_location on and editable (kill switch). |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                             | Recorded in full  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Tue 22 Dec 2026 | B38a | Decided by Claude (technical; B38a switch-on, as 03 §1.6 and 06 §9.10 already say): `features.live_location` is true and editable as shipped, so sharing works for everyone and an admin can still switch it off from the console (the security review's one medium condition). The version stays 1. PT-LIVE-05's Maestro-trip log grep stays owed on staging; a local stand-in found no coordinate. | 03 §1.6, 06 §9.10 |

## steps-status

```yaml
steps:
  B38a:
    status: in-progress
    notes: 'features.live_location is on and editable (the kill switch); live sessions, the stop rules, the driver and passenger clients and the passenger car are built; owed: live pickup range, the time-limit notice, the car drawing, sign-out stopping the driver task, PT-LIVE-05 on staging'
```
