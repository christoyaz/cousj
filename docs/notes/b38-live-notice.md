# b38-live-notice

B38a, the live-location notice before the phone's own location question at Start trip (reported by the documents thread, Annex F of the legal drafts: Start trip showed the phone's prompt with no explanation from the app).

Notes as built:

- The design has it: 08's `live.disclosure` (`live_location@v2`) is shown "right before the OS location prompt while the permission is not yet granted on the device" (Play's prominent disclosure); 05 M38 and §10.4 say the consent is recorded at publish and asked again at Start trip only after a withdrawal or a new version. The app did the second and not the first: with a current consent and no permission yet, `checkLiveReadiness` went straight to `requestForegroundPermissionsAsync`.
- `locationPromptDue()` (`live-readiness.ts`) says whether the phone will still ask (permission not given and not refused for good; a phone that cannot say counts as not due). `useTripDayActions` checks it at Start trip and at « Share my position », after the consent check: with a current consent and a question still to come it opens the same M38 sheet (the published `live_location_notice`, « Share my location » / « Not now »), flagged `notice: true`. « Share my location » there records nothing (the consent stands) and goes on to sharing, which asks the phone; « Not now » shares nothing and shows « Location access wasn't allowed » (the trip runs unshared). When the consent is also due, the one consent sheet is the notice: no second sheet.
- Phone flows that press Start trip: `tripday/live-share.yaml` and `arrival/arrived-wrap-up.yaml` now tap « Share my location » on the notice when it shows, before the phone's permission dialog (never run on a device). The shared sub-flow `common/start-trip.yaml` of the trip day flows branch (PR 813) needs the same step after its `tapOn: 'Start trip'`.
- Critical bar (live location, design 08 §23 row P2 live): the notice is the in-app disclosure that L-1 and `live.disclosure` require before the phone's prompt; the app still asks only for the foreground permission (L-2, no background API) and records no consent by the notice.
- Wording is the design's, verbatim from the published notice; no new copy, no new key. Not seen on a device (the phone's prompt cannot be seen in a component test).

## CHANGELOG

### Fixed

- Start trip: the live-location notice is shown before the phone asks for the location, also when the consent is already given.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the notice before the phone's location prompt at Start trip. |
