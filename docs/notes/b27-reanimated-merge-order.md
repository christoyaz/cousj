# b27-reanimated-merge-order

A pnpm patch for Reanimated 4.5.1 on Android: when one commit holds two updates of a view, the newest wins, not the
oldest (upstream pull request 10052). It is **not** the cure, or not alone, of the sheet that vanished behind its scrim in
Android run 53188859582: the patched build lost 1 of 200 in run 53215858826. On hold, not to land. ADR 0036.

The suite `sheets` (by hand only) opens two sheets, up to 200 times each, to look for the fault with and without the patch.

## CHANGELOG

### Fixed

- B27: on Android, a view that gets two animated updates at once shows the newer one (a patch for Reanimated;
  it does not cure the bottom sheet that vanishes while its scrim stays: run 53215858826 lost one with it).

## AI-USAGE

| Date           | Step | What was done                                                                              |
| -------------- | ---- | ------------------------------------------------------------------------------------------ |
| Sat 2 Jan 2027 | B27  | Cloud thread (Claude Opus): the Reanimated merge-order patch, its check test and ADR 0036. |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                                                      | Where    |
| -------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Sat 2 Jan 2027 | B27 | Decided by Claude: carry upstream's one-line merge-order fix as a pnpm patch of Reanimated 4.5.1, not an upgrade to 4.5.4 or later, which changes much more native code just before the submission. On hold the same day: the patched build lost a sheet too. | ADR 0036 |
