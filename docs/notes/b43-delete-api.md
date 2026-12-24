# b43-delete-api

B43 part 5d, the client side of M61 (05 M61; 03 §3.18). `@cousj/schemas` gets `parseDeletionBlockers` and `parseDeletionRequest`;
`@cousj/api-client` gets `getDeletionBlockers` and `requestAccountDeletion`, over the two calls part 5a put on main
(`get_deletion_blockers()`, `request_account_deletion()`). The request is refused with `reauth_required` when the sign-in is older than the
step-up window; the screen (next part) answers that with a fresh sign-in. An unknown blocker kind is a malformed answer (the screen
could not say what to do). No migration, no new server call.

Red output: `/mnt/project-files/lanes/B43-deletion/part-5b/red-delete-api.txt`.

## CHANGELOG

### Added

- B43: the app's client can read what keeps an account deletion waiting and ask for the deletion.

## AI-USAGE

| Date            | Step | What was done                                                                                            |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet wrote the schemas and client for M61's two calls (test first); Opus critique on the pull request. |
