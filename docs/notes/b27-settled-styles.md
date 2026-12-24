# b27-settled-styles

The map sheet of the pin page could vanish when the point's check ended.

## CHANGELOG

### Fixed

- B27: a change against a sheet vanishing after its content changed: Reanimated keeps a finished animation's style
  itself again (its flag `FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS` is off).

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B27  | Cloud thread (Claude Sonnet): traced the vanishing sheet to a known Reanimated fault. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                     | Recorded in full                   |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Thu 24 Dec 2026 | B27 | Decided by Claude: turn off Reanimated's `FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS` (upstream issue 10805) rather than move off Expo SDK 57's Reanimated 4.5.1. React commits carry more animated views; no new dependency. | `docs/notes/b27-settled-styles.md` |
