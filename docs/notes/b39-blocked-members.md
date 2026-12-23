# b39-blocked-members

B39: Profile's "Blocked members" row no longer dead-ends. `(app)/profile/blocked` (M63b) re-exports `BlockedMembersRoute`: a card with its own bar (the new `ListPageFrame`, shared with My reports), the existing `BlockedMembersScreen` fed by a new `useBlockedMembers` (`list_blocked_users` under the 10 s limit, full names only; `unblock_user` for one member), Get help to M67, and a snackbar for how an Unblock ended.

Notes as built:

- Unblock needs no key: `unblock_user` is idempotent. Members are unblocked independently (the screen's `unblockingId` became `unblockingIds`); a second tap on the one being unblocked sends nothing, and a call that hears nothing for 10 s is `failed`; a success drops that row only; a refusal or a thrown call keeps the row and shows "Couldn't unblock <name>. Try again." Unblocking restores nothing, so the screen promises nothing more (03).
- Two new rows: `profile.blocked.unblocked` and `profile.blocked.unblock.error`. No database change.
- Not checked on a device: Jest only.

## CHANGELOG

### Added

- B39: Blocked members opens from Profile (M63b), with Unblock.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B39  | Cloud thread (Claude Sonnet): the blocked members page from Profile, tests first. |
