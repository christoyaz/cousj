# b50-request-id-edge

B50, request id part 2 (design 01 §7.2, 08 §15.6, ASVS 16.5.1): the edge gives every API call one request id. Caddy makes a UUID per call
on the API site, sends it upstream as `X-Request-Id` in place of any value a client sent, puts it on every answer of the site (the
limiter's 429 and the 404 too, the upstream's own header dropped), lets the console's browser read it
(`Access-Control-Expose-Headers`), and writes it to the access log as `request_id`; a client's own value is not logged. Envoy
would replace that id (a call carrying `X-Forwarded-For` is an outside one), so `infra/envoy/entrypoint.sh` starts the vendored Envoy
entrypoint on a patched copy of its listener template with `preserve_external_request_id: true` (the vendored folder is not edited)
and does not start if the line did not land. Both are edge and host files (Caddyfile, the compose overlay) and reach staging with the
usual deploy. Proved by `caddyfile.test.ts` and `envoy-request-id.test.ts`, and by a run of the real Envoy v1.39.6 with the
vendored files and the wrapper (the unpatched control replaced the id, the patched one kept it) behind stock Caddy 2.11.9
with copies of these rules, in front of a small upstream.

## CHANGELOG

### Added

- B50: every API call carries a request id in the answer's `X-Request-Id` header and in the access log.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet): the edge's request id in the Caddyfile, its test, proof. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B50 | Decided by Claude (technical): Caddy overwrites a client's X-Request-Id on the API site and drops the upstream's answer header, so the id is always the edge's; the console may read it through an added expose-headers line. | 01 §7.2          |
