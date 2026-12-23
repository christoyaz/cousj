# b50-request-id-edge

B50, request id part 2 (design 01 §7.2, 08 §15.6, ASVS 16.5.1): Caddy gives every API call one request id. On the API site it
makes a UUID per call, sends it upstream as `X-Request-Id` in place of any value a client sent, puts it on every answer
of the site (the limiter's 429 and the 404 too, the upstream's own header dropped), lets the console's browser read it
(`Access-Control-Expose-Headers`), and writes it to the access log as `request_id` without the client's own value.
It is a change of the edge's Caddyfile, so it reaches the host with the usual deploy. Proved by `caddyfile.test.ts` and by a
run of the stock Caddy 2.11.9 image on a copy of these rules in front of a small upstream (the custom build with the
rate limiter was not built): the client's value never reached the upstream, each call got a new id, the answer held
one header, and the log's `request_id` matched it. The full chain through Envoy and Kong is first seen on staging.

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
