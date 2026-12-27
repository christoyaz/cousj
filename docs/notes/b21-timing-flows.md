# b21-timing-flows

The two phone flows run by hand, `tripday/late-arrival` and `tripday/geofence-arrival`, could not pass in the Android
lane: the runner reset the demo the usual way (the late arrival needs a demo dated back 67 minutes) and stopped every
flow after 10 minutes (the geofence arrival takes about 27). The runner now gives each what its header asks for. For
the late arrival it also stops the auto-close job on the local database, since the dated-back trip is already due to be
closed; the next flow's reset brings the job back, and the job itself stays covered by the pgTAP tests. Neither flow
has run on an emulator yet. They run with the suite `manual`.

## CHANGELOG

### Changed

- B21: the Android runner sets up the late-arrival and geofence-arrival flows as they need.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): runner setup for the two clock-bound arrival flows. |
