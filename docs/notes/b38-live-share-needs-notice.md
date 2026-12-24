# b38-live-share-needs-notice

B38a: a follow-up to the live-location notice (PR 855). The notice steps in the phone flows are optional, so a flow passes on a build that never shows the notice. `tripday/live-share` is the one flow meant to prove the notice, so it now requires it.

Notes as built:

- `e2e/maestro/tripday/live-share.yaml`: after Start trip the flow waits up to 15 s for `live-consent-confirm` (enabled), with no `optional`, and taps it; then the phone's permission dialogs as before. The permission must not be given yet (fresh install or cleared app data), or the phone never asks and the notice is not due; the flow's header says so. The other flows (`arrived-wrap-up`, the shared `common/start-trip`) stay optional, so they pass on a phone where the permission is already given.
- No existing wait or limit changed.
- Proof: `tools/ci/live-share-notice.test.ts` (2 of 2 red before, record `lanes/B38-day/red-live-share-notice.txt`). Never run on a device or an emulator.

## CHANGELOG

### Fixed

- Phone flow `live-share` now fails when the live-location notice does not show before the phone's own question.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the live-share flow requires the notice. |
