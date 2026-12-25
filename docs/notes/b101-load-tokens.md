# b101-load-tokens

B101, part 2a-ii: the token tool for the load runs (design 09 §4.13). `tools/load/tokens.ts` signs fictitious demo members in the way the app does (GoTrue, the identity provider's login page, the PKCE code exchange) and writes their short-lived access tokens to one file outside the repository (the path guard of part 2a-i: mode 0600, never through a link). On staging the tool talks only to our staging API and identity provider, signs in at most 20 members, one every few seconds (every request has a 20-second limit), never a staff persona, and refuses to start or go on in the host's backup window or near its nightly (checked before every sign-in). Nothing in `supabase/` changes and nothing runs on its own: the scenarios that read the file come in the next parts, and no sign-in against staging is made by this part.

## CHANGELOG

### Added

- B101: `node tools/load/tokens.ts --out <file> --count <n>` signs fictitious demo members in on the local stack (up to 35, all the active fictitious members of the demo), or on our staging host (up to 20, never a staff persona), for the signed-in load scenarios.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the load token tool, cut from part 2a (the second small piece). |
