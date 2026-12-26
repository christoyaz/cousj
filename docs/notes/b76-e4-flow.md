# b76-e4-flow

The e4-01 phone flow (`e2e/maestro/e4/double-blind.yaml`, demo DS-X4-1) is written but has never been run: it needs
an emulator or a phone, and `features.ratings` on in the local database only. It is not in the `core` suite. The Android lane cannot run it yet: it has no way to turn the flag on, and the flow is not in the lane's list of second-persona flows (add both at G-X4, with a longer time limit for this flow). Its counts need the seed's ratings (PR 1144), which land first.

## AI-USAGE

| Date            | Step | What was done                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B76  | Cloud thread (Claude Sonnet): the e4-01 Maestro flow, written and not yet run. |
