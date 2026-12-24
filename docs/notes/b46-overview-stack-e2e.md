# b46-overview-stack-e2e

The Overview on the demo seed in a real browser with a real sign-in (design 06 §9.2 Acceptance), and the local
stack's second factor turned on so the console's `/mfa` page works.

## CHANGELOG

### Added

- B46: a Playwright spec that signs in as the seeded moderator with a one-time code and checks the Overview's and the sidebar's counts on the demo seed, per campus too (`pnpm e2e:console -- --config playwright.stack.config.ts`, after `pnpm demo:reset --target local`).

### Changed

- B19: the local Supabase stack enrolls and verifies TOTP factors and allows the console's two local callback addresses.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B46  | Cloud thread (Claude Sonnet): the one-time-code sign-in helper and the seeded spec. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B46 | Decided by Claude: `supabase/config.toml` turns TOTP enrolment and verification on for the local stack (they were off, so `/mfa` could not start) and lists the local console's callback addresses. The seeded spec runs in Chromium at one desktop size only, not the three browsers and two sizes of 06 §13.3, which the stand-in specs keep. Staff MFA stays required. The seeded spec is apart from the stand-in specs and CI does not run it yet. | 08 §5.7, 06 §4.5 |
