# b23-ie3-marks

The late marks of the demo seed (B23, part IE3; demo scene DS-10), and tests that pin the states DS-04, DS-07 and DS-11 expect.

Notes as built:

- New layer `tools/seed/seed-marks.ts` from `supabase/seed/demo-marks.json`, loaded after the safety layer. It holds a pending late arrival, a passenger's late cancellation and a driver's late cancellation (02 §14.4 "Marks"). Nothing else in the seed changes; no migration and no screen.
- The late arrival is measured by the database: the seed stores the driver's tap and each completed seat's tap 9 minutes after the promise on a completed to-campus trip (P06), calls `private.evaluate_late`, which writes the trip's band (`half`), the seat's late time, the driver's pending mark and the two `late_arrival.marked` notices (the seed runs with no caller, so the driver is told as well as the passenger, which a real driver tap does not do; kept on purpose for the demo inbox). Afterwards the seats' completion, the Verified stamps that equal it and the after-arrival chat lines move to that arrival (as `complete_booking` would have written them). The mark has no dispute, so C04 does not list it. The demo profile shortens the contest window to 3 minutes, which would let the contest job confirm the mark, so the seed sets `contest_until` to the reset plus 24 hours.
- The two late cancellations are seats made the way the safety layer makes an absent one, then ended by `private.end_booking` (the function the cancels use), with the two `reliability_events` rows the cancels insert: a passenger's 90 minutes before a past trip (P05), and a driver's 90 minutes before P10 (the trip the seed already cancelled), with the reason `car_problem` and a short text. No notice is written for either. Trip seat counts stay at live seats only (B47).
- None of the marks names Karim, Maya, Léa, Jad or Elie, or Maya's past driver.
- The scene states DS-04 (only Léa and Jad ask Karim; Maya asks live), DS-07 (Maya's seat on today's trip) and DS-11 (Maya's seat on T1; Elie linked to nobody) were already in the seed; `seed-marks.test.ts` now keeps them there.
- Not in this PR, on purpose: `features.live_location` stays off (design 03 §1.6 and 06 §9.10 make it ON from B38a for everyone, not a demo value; the migration that turns it on was never written, so DS-07's Start trip sharing is refused until it lands), and staging has no demo reseed at all (`demo:reset --target staging` is not built, `infra/scripts/demo-reset.sh` does not exist), so a merge of this change reaches only a local reset.

## CHANGELOG

### Added

- B23: the demo seed holds a pending late arrival and a late cancellation by a passenger and by a driver, for demo scene DS-10.

## AI-USAGE

| Date            | Step | What was done                                                                                          |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the late marks layer of the demo seed and the tests of the scene states. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                      | Recorded in full           |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Tue 22 Dec 2026 | B23 | Decided by Claude (technical): the seeded late arrival is measured by `private.evaluate_late` from stored arrival taps, and keeps a 24-hour contest window instead of the demo profile's minutes; the seeded late cancellations use `private.end_booking`; `features.live_location` is not seeded (it is a design default, not a demo value). | `tools/seed/seed-marks.ts` |

## steps-status

```yaml
steps:
  B23:
    status: in-progress
    notes: 'part IE3: the pending late arrival and the two late cancellations of DS-10 (tools/seed/seed-marks.ts); staging reseed and the live_location turn-on are separate pieces'
```
