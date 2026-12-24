# hook-git-dir-in-tests

A push from a linked git worktree let the tools tests write into the real repository: local `main` moved, a junk
branch and remote appeared, `core.bare` was set (seen Sat 19 Dec 2026).

Cause, seen in a throwaway clone: git exports `GIT_DIR` to a hook only when the push comes from a linked worktree. The
variable wins over `-C` and the working folder, so the `git init`, `commit` and `checkout -b` of a test, or of a
script under test, went to the repository it names.

The hook now runs its checks without git's repository variables, and every test file in `tools/` starts without any
`GIT_*` variable, so a test run started by hand with `GIT_DIR` set is safe too.

## CHANGELOG

### Fixed

- B02a: a push from a linked worktree no longer lets the tools tests write into the repository.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B02a | Cloud thread (Claude Sonnet): a hook's GIT_DIR kept away from the tests' git calls. |
