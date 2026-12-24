# b28-consent-publish

A sheet the app unmounts while it is open reports nothing when the library ends its close (B28, core bug).

## CHANGELOG

### Fixed

- B28: publishing after accepting the live-location consent opens the published page or shows why it was refused,
  instead of staying silently on the review.

## AI-USAGE

| Date            | Step | What was done                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B28  | Cloud thread (Claude Sonnet): a failing test with the library's real sheet modal, then the fix of the sheets. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                | Recorded in full                      |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Thu 24 Dec 2026 | B28 | Decided by Claude: an unmounted ConfirmSheet or ModalSheet calls neither onCancel nor onDismiss; an owner that takes an open sheet away clears its own open state (Home's attention list, M31 on the passenger's trip). | `apps/mobile/src/ui/ConfirmSheet.tsx` |
