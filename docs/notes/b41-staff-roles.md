# b41-staff-roles

B41: grant and revoke a staff role on the console's Staff page, and the sidebar link (06 §9.6, C06).

Notes as built: `adminGrantRole` and `adminRevokeRole` (`@cousj/api-client`, answers parsed by `parseRoleGranted` and `parseRoleRevoked` in `@cousj/schemas`) call `admin_grant_role` and `admin_revoke_role` with the member, the role and the reason only: neither RPC takes a client request id, so a repeat after a lost answer reads `already_has_role` (grant) or `invalid_state` (revoke) instead of replaying. `/staff` gains a "Grant a role" section (the sanctions page's member search, a role choice, then the reason dialog with the typed word GRANT and the reminder to check the confidentiality commitment) and a Revoke button beside each moderator or admin role (reason dialog, no typed word, as the design has it). A refused call keeps the dialog and the typed text with the server's sentence (`self_action_forbidden`, `last_admin`, `target_not_active`, `already_has_role`, `reauth_required`); a success shows one status line and reads the list again. The member search now hands the page the name as well as the id. The sidebar gets a second item, "Staff and roles", beside Members, shown to every staff member until the shell reads the role; the server still refuses a non-admin. Still owed: Playwright and axe for C05 and C06, B45's cap on `wallet.step_up_max_age`, and the staff-alert block issue.

## CHANGELOG

### Added

- B41: an admin can grant and revoke the moderator and admin roles from the console's Staff page, and the sidebar links to it.

## AI-USAGE

| Date            | Step | What was done                                                                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Fri 18 Dec 2026 | B41  | Cloud thread (Claude Sonnet): typed admin_grant_role and admin_revoke_role, the Staff page's grant and revoke dialogs, the sidebar link. |
