# b50-request-id-functions

B50, request id part 1 (design 08 §15.6, ASVS 16.5.1, PT-ERR-01): every Edge Function answer now carries a request id.
`_shared/request-id.ts` wraps the eight functions' `Deno.serve`: the id is the `x-request-id` the request came with when it is
a UUID (the proxy's once it sets one; nothing is decided on it), else a new one; it goes in the `x-request-id` header of every answer and in the `request_id` of an error answer's JSON
body; an uncaught fault is a generic 500 `{code: "PT500", message: "internal", request_id}` with nothing of the fault, and
a server error whose body names no `code`, `message` or `error` (an empty `{}`) gets `code: "internal"`, so no 5xx answer is left without a name; a failed answer writes one log line with the function, the id and the status (the function's own outcome line, written
before it, has no id, so the two are matched by their time). Not done here: the app and the console show
a reference they make themselves, not this id (the next part), and PostgREST and Auth answers have no id until the proxy
gives one (a Caddy change, which is a host change and waits for the coordinator).

## CHANGELOG

### Added

- B50: Edge Function answers carry a request id, in a header and in the error body.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet): request id for the eight Edge Functions, its test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B50 | Decided by Claude (technical): the catch-all answers `message: "internal"` (not `internal_error`), the shape the clients already read as an unknown code, and the id is the proxy's UUID when given; no GlitchTip, so only the id is logged. | 08 §15.6         |
