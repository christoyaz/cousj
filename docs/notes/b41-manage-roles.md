# b41-manage-roles

The member page's admin link to the Staff page (design 06 §9.5, amendment S0-137), and the Overview's report and
contest counts on the demo seed (§9.2 Acceptance).

## CHANGELOG

### Added

- B41: an admin sees "Manage roles" under the Decide panel of a member, a link to the Staff page.
- B46: an integration test reads `admin_overview` on the demo seed as the seeded moderator: the report and contest counts, for all campuses and for each active campus.

## AI-USAGE

| Date            | Step     | What was done                                                                                              |
| --------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B41, B46 | Cloud thread (Claude Sonnet): the Manage roles link with tests, and report and contest counts on the seed. |
