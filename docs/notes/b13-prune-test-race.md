# b13-prune-test-race

B13. A push integration test read a member's push tokens as soon as the outbox row said `sent`, but the function
prunes dead tokens after it marks the row, so the test could fail on a good build. It now waits for the prune, then
makes the same assertion.

## CHANGELOG

### Fixed

- B13: the push test waits for a dead token to be pruned before it reads the tokens.

## AI-USAGE

| Date            | Step | What was done                                                     |
| --------------- | ---- | ----------------------------------------------------------------- |
| Sun 27 Dec 2026 | B13  | Cloud thread (Claude Sonnet): fixed a timing race in a push test. |
