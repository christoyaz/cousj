# 08 · Application security

> Sources: 08 §24 (chapter 8); 08 §14, §15. Written at: B51 (core), B106 (complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

Every state change goes through a database function that checks the caller and its arguments; clients have no direct write access to tables ([chapter 5](05-authorization.md)). The design is [08 §14–§15](../design/08-security-privacy.md).

## Validation

Three layers: zod schemas in `packages/schemas` (the app and console also parse server answers with them), the database function, which re-checks everything, and database constraints.

| Field       | Rule as built                                                                                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coordinates | `publish_trip` accepts latitude 33.05 to 34.70 and longitude 35.10 to 36.63 (narrower than 08 §15.2's box, per 04) and within the set distance of the campus                                                            |
| Free text   | `private.clean_text`: Unicode NFC, control and bidirectional override characters removed, blank lines capped, trimmed (`24-request-rpcs.test.sql`, `36-send-message.test.sql`); length limits by constraint or function |
| Ids         | UUIDs; deep links accept lower-case UUID v4 only                                                                                                                                                                        |
| Choices     | Database enums and closed lists                                                                                                                                                                                         |
| Times       | `timestamptz`; publishing limits in `publish_trip`                                                                                                                                                                      |

## Injection

- The database functions use static SQL. The only dynamic `EXECUTE` in the migrations re-creates the audit action catalogue while a migration runs, through `format()` with `%L` (`20261222610000_b20_list_audit.sql`, `20261222630000_b40_report_conversation.sql`). CI refuses an `EXECUTE` built by concatenation and requires `format()` with `%I` or `%L` (`tools/checks/sql-conventions.ts`).
- The API layer (PostgREST) parameterises queries. The one substring search on member data (staff user search) escapes the `LIKE` wildcards.
- Semgrep runs on every pull request with its TypeScript, React, secrets and OWASP packs and one project rule file (two rules, both against a direct table write from the console). The other project rules of 08 §15.3 are not written as Semgrep rules; the raw-`fetch` one exists as a test (`tools/ci/edge-fetch.ts`).
- **Injection attack tests** run on the local stack and in CI (`tools/pentest/inj/pt-inj.int.test.ts`): `security/pt-coverage.yaml` marks PT-INJ-01 to 04 as proven on the local stack. Malformed requests: `tools/pentest/err/pt-err.int.test.ts` (partial). No injection test has run against a deployed host; ZAP's scan of staging on 31 Dec only listened ([chapter 16](16-security-testing-and-evidence.md#results); B99).

The automated cases pass or fail in CI on each change.

TODO(docs): the SQL-injection results of the self-test (B99).

## Output encoding

- The app shows member text only through React Native `<Text>`. It uses no WebView; sign-in opens the system browser. Legal pages use a small renderer for a Markdown subset; only `https:` links without user name or password are links, and opening one asks first with the host shown (`apps/mobile/src/lib/markdown-lite.ts`).
- The console relies on React escaping, renders no HTML or Markdown from members, and has a strict CSP ([chapter 7](07-communications-storage-and-secrets.md)).
- The data export's HTML summary runs no script and loads nothing (`supabase/functions/export-my-data/summary.test.ts`).

## Server-side requests (SSRF)

- No Edge Function fetches an address supplied by a member.
- The routing call goes through `safeFetch` (`packages/net/src/safe-fetch.ts`): an allow-list of origins, plain HTTP only for internal names, no redirects, a 5 s time-out, a 1 MiB cap and a content-type check (`safe-fetch.test.ts`).
- The other outbound calls (Expo Push, the project's own API and Storage) use `fetch` with a time-out to addresses taken from server configuration, not through `safeFetch`. The rule that forbids a raw `fetch` (08 §15.5) is a test over the functions' syntax tree (`tools/ci/edge-fetch.ts`, `edge-fetch.test.ts`), not a Semgrep rule; it allows three files, the push sender among them.
- The routing engine (OSRM) has a compose service behind an off profile, with no published port; a graph was installed on staging on 26 December 2026 ([TD chapter 09](../td/09-matching-maps-routing.md), [ADR 0024](../adr/0024-routing-engine-image.md)).

## Errors

- Database errors carry a stable code and an `errors.<code>` key; a CI test keeps codes and English strings in step (`tools/checks/error-catalogue.test.ts`).
- Edge Function failures return a code or a bare status without stack or SQL text, and log codes and counts only. API answers carry an `X-Request-Id` made at the edge, and Edge Function error bodies carry it too. There is no error-tracking service (removed from the project on 15 Dec 2026).
- On failure, database calls roll back and sign-in hooks refuse the token.

## Deep links

`apps/mobile/src/lib/links.ts` (tests beside it) accepts only the build's own scheme, printable ASCII up to 500 characters, a closed list of routes, UUID v4 ids and listed parameters. A link carrying a token is refused whole. A link only navigates; the screen then reads under the database's row rules. A notification's `deep_link` is also limited by a database constraint. Not fuzzed on a device (PT-DL-01, B99).

## Authentication of the Edge Functions

The gateway's token check is off for the functions (ADR 0017), so each checks its caller: member functions pass the member's token to PostgREST, which verifies it, before acting; `search-trips` holds no service key and searches with the member’s own token (`supabase/functions/search-trips/`, tests beside it); scheduled functions require an HMAC-signed header (`_shared/internal-auth.ts`); `ops-health` requires a token.

## Rate limits

Database counters (`private.rl_hit`) return `rate_limited` with the time to wait. Limits are settings (08 §14.2). A call that is refused or fails rolls its count back, so these limits count successful calls; the per-address edge limits ([chapter 7](07-communications-storage-and-secrets.md)) count every request.

Limited today: publishing and editing trips, trip quotes, searching trips and passenger requests, creating ride requests, invites and passenger requests, contests, live starts per trip, messages (short window and daily), reports, blocks, consents, data export, push-token registration, staff user search.

Attack tests cover part of the limits on the local stack (`tools/pentest/rate/pt-rate.int.test.ts`; `security/pt-coverage.yaml` says which cases are partial). PT-RATE tests against a deployed host are not run (B99). The sign-in service's own limits are not set by the project's staging configuration and have not been verified.
