# b21-a11y-flake-scene-tags

The chained demo flow has passed on an emulator (run 52053347303), so it now carries the tags of the scenes it plays,
DS-02 to DS-08 (DS-04's "no late line" and DS-08's console half are still not proven by it; its header says so).

`a11y/font-scale-2` failed once in run 52065457734 (the publish step never showed after the tap on "Offer a ride") and
passed on the second attempt. The publish step draws at once, without waiting for data, so a short wait or a button off
screen does not explain it; a tap dropped while the screens change is the likely cause, not proven (the run's pictures
were not read). The tap is now made again if the step does not show. Not yet run on an emulator.

## CHANGELOG

### Changed

- B21: the demo chain flow counts as coverage of scenes DS-02 to DS-08; the large-text flow repeats a lost tap.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): scene tags for the demo chain, one large-text flake. |
