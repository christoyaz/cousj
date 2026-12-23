# b39-block-from-person-card

B39: the person card's Block no longer dead-ends on M68. `(app)/block/[userId]` (M63) re-exports `BlockRoute`: it reads the member's name through `usePersonCard` and the shared upcoming trips the block cancels through a new `useBlockEffects` (`get_block_effects` under the 10 s limit, Try again on a failure), shows the existing `BlockSheet` in a modal sheet over a plain pushed page, runs `block_user` through a new `useBlockMember` (one key per confirmation, kept after a failure, a tap while a block runs sends nothing), says "<name> is blocked." in a snackbar and goes home when it goes. Block stays off until the shared trips are known (the sheet's rule).

Notes as built:

- `not_found` from either read (a member outside the caller's ride context, one the caller may not block, an unknown id) and a missing or listed id are M68 and never say "blocked"; a non-uuid id makes no call.
- After a block the route goes home (`/`), not back: the card it came from now belongs to a member out of reach and would only show M68.
- The sheet is hosted as ReportRoute's is (a plain pushed page, not a `transparentModal`, because `ModalSheet` draws in the root host's portal). Not checked on a device: Jest only.
- No database change: `get_block_effects` and `block_user` exist (B39 1b/3).

## CHANGELOG

### Added

- B39: Block from the person card opens the block sheet (M63), with the shared trips it cancels.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B39  | Cloud thread (Claude Sonnet): the block route from the person card, tests first. |
