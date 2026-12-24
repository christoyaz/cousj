# b38-day-refused-tap

B38, DS-07 fault 3 (`audits/break-DS-07-24dec.md` §3): a trip-day tap that the server refused as `invalid_state` (Arrived, « I'm here », Absent, Start trip's neighbours, the pickup code, the passenger's taps) did not read the trip again and said « This can't be done any more. Refresh and try again. » on a page that has no refresh.

Notes as built:

- 05 §4.4 (absent and arrival rows): `invalid_state` means the trip or the seat changed meanwhile, so every trip-day tap that the server refuses with it reads the trip again (driver `send` and `sendCode`, the queued taps in `useArrivalTaps`, the passenger's `send`), done once in the shared hooks. Only Absent, « Driver didn't come » and the arrival taps say « This was already recorded. » (new key `tripday.alreadyRecorded`), as the design row has it (a seat or trip cancelled meanwhile is also refused as `invalid_state` on these taps, where the sentence is not quite true; the design row has no exception, so none is built): for « I'm here », « I'm on board », the pickup code and Start trip a cancelled seat or trip also gives `invalid_state`, where that sentence would be false, so they keep the generic one. A refused quick reply (a closed or read-only chat) keeps the generic sentence and reads no trip (`refusedQuiet` in the tap queue). Opus round 1 found both mistakes of my first version; proofs in `usePassengerDayActions.test.tsx` and `useTripDayActions.test.tsx`.
- An existing test used `invalid_state` as a stand-in refusal for Absent and pinned the old sentence (`useTripDayActions.test.tsx`, « the newest notice shows »); it now asserts the design's key (the same exact-key strictness, a different key).
- Proof tests: `TripDayRefusedTap.test.tsx` (from the DS-07 audit, 3 of 3 red before, record `lanes/B38-day/red-refused-tap.txt`).

## CHANGELOG

### Fixed

- Trip day: a tap the server refuses because the trip changed meanwhile now says « This was already recorded. » and reads the trip again, instead of asking for a refresh the page does not have.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): a refused `invalid_state` tap reads the trip again. |
