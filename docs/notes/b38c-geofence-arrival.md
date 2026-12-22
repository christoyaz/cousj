# b38c-geofence-arrival

B38c part 2a, the server half of automatic arrival at the campus (DS-07): `report_arrival` takes the geofence source (03 §3.9, §3.10, §4.7; 04 §6.1 to §6.3).

Notes as built:

- Migration `20261222030000_b38c_geofence_arrival.sql` (expand only, `create or replace` of `report_arrival` and of `admin_get_dispute`, signatures and grants unchanged). `source = 'geofence'` needs `features.live_location`, a trip-level call (no seat list), a `to_campus` trip and `evidence.dwell_s`; otherwise `invalid_input` with `source`/`not_available` or `dwell_s`/`required`. The stored event is the tap's, with source `geofence`; part 1's `evaluate_late` already measured it.
- The server sets `far`, `mocked`, `teleport` and `offline_late` on every event, taps too. An early geofence still answers `confirm_early_required` (the phone cannot confirm); the driver's tap with the confirmation is then the fallback (04 §6.1's "Arrived?" notification).
- Settings `arrival.client_ts_trust_s` (120) and `arrival.dwell_max_s` (120), both staff-visible. `arrival.dwell_max_s` caps the device's `dwell_s` (a long claimed dwell would backdate A up to the whitelist's 600 s) and is rounded down to a 10 s step.
- `arrival_events.late_by_s` (set at insert on a trip-level event of a `to_campus` trip: `effective_ts - latest_arrival_at`, floored at 0, the design's formula for geofence too) and the kind `departed` (widened only; its writer is the ETA calibration's).
- `report_arrival` answers `late_status` once the trip is `arrived` or `completed` (null while it runs), on a replay too.
- A device time that is not believed (received more than `arrival.client_ts_trust_s` after its stamp) is stored as no device time, so the raw stamp is lost between 120 s and 30 minutes (beyond that `offline_late` records the gap). `too_early` still reads the stamp as sent, so a disbelieved stamp cannot hide an early tap. Backdating is bounded by the two allowances together: a 120 s stamp plus a 120 s dwell can move A by 240 s.
- `admin_get_dispute` mapped every source but the two taps to `system`; a geofence event now reads `driver` (the driver's phone's claim, not the server's). 06 §9.4 wants its own label, « on-device geofence »: a console string, owed. `packages/schemas` accepts `geofence` as an arrival source of `get_trip_wrap_up`.
- `features.live_location` is false in the migrated database, so the geofence is refused until the student or the console turns the flag on (its own step; EB2's note moved it to the app part).
- `36-arrival-events` T-GEO-1's name pattern `^(lat|lng|lon|coord)` matched the new `late_by_s`; the test now excludes that one column name and nothing else (the type check keeps covering every column).
- Owed, part 2a-2 (built, saved in `lanes/QH/part-2a2`): seats dropped off one by one on a `to_campus` trip are still unmeasured (part 1's LOW; `evaluate_late` must read the last list call's seat events, so the sharing keeps ending as `last_dropoff`, 03 §3.16) and the client call `reportGeofenceArrival` with the evidence type.
- Known limits at this head, both for part 2b (`open_contest` for `late_arrival`): a late mark has no contest yet, so an honest offline « Arrived » whose stamp is older than 120 s and that was on time by the stamp is measured from its receipt and may mark the driver, and a geofence-late mark is not pushed to the driver (`private.emit` is silent when the caller is the recipient: the phone's answer carries `late_status`, and the app shows the notice; the driver's push needs an emit option, with the contest).
- Owed, part 2b: the 15-minute replacement (T-LATE-5: a second trip-level event inside `late.reevaluate_window`), `open_contest` for `late_arrival`, and the revival of a voided mark. Owed to the app: the on-device detector (04 §6.1) calling `reportGeofenceArrival`, the early-geofence fallback prompt, the "Arrived at {campus}? Tap to confirm" notification, stopping sharing on the arrival; the flag `features.live_location` must first be turned on (it is false, see above). Owed, B38c later: a writer for `departed` events.
- Not done on purpose: no check that a live session exists for the geofence call (the demo seed starts trips without one, and a modified client could start one anyway; the dwell cap, the flags and the contest bound it).

## CHANGELOG

### Added

- B38c: the driver's phone can report arrival at the campus by itself (the server side): the geofence source, server flags on every arrival, and a limit on how far back a device clock is believed.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): part 2a, report_arrival takes the geofence source. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Recorded in full        |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical; B38c part 2a): a device time that reaches the server more than `arrival.client_ts_trust_s` (120 s) after its stamp is not believed; it is stored as no device time, so `effective_ts` is the receipt and a backdated stamp cannot make an arrival read on time. It applies to the geofence as well as to the tap (an honest offline gap makes A later by that gap; the contest for a late mark comes with part 2b). `offline_late` stays 03 §3.9's 30 minutes, information only. The setting is `arrival.*` and not `late.*` as the part-1 review proposed, so the rules snapshot of a booking (which copies the `late.*` keys) does not grow. | 03 §3.9, §3.10, 04 §6.1 |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical; B38c part 2a): the geofence's `dwell_s` is capped by `arrival.dwell_max_s` (120 s: the detector's dwell confirms at 60 s and a transit confirmation needs 30 s of fixes, 04 §6.1; a larger cap lets a driver who is late claim an earlier entry, and the cap only ever moves A later for an honest driver). The server stores no coordinate, so the geofence is the device's word: it is bounded by that cap, the flags, the 120 s rule and the driver's contest, not verified.                                                                                                                                                                | 03 §3.9, §3.10, 04 §6.1 |

## steps-status

```yaml
steps:
  B38c:
    status: in-progress
    notes: "part 1 built: the late evaluation, the driver's mark, late_arrival.marked and the wrap-up's late; part 2a built: report_arrival takes the geofence source, the flags, the device-time rule; part 2b (the 15-minute replacement, the contest) and the on-device detector follow"
```
