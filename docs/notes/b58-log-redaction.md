# B58 — no photo name or signed link in the stack's logs

## CHANGELOG

### Security

- The stack's logs no longer hold a photo's file name or a link that opens it, and the API gateway no longer logs
  request addresses at all (B58).

## AI-USAGE

| Date            | Step | What                                                                                                  |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B58  | Cloud thread (Claude Sonnet): the edge, gateway and Storage log settings, shown on the pinned images. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                       | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B58 | Decided by Claude: Envoy logs no request (Caddy's redacted log covers each one) and Storage logs at fatal, which also drops its error lines; a Storage fault is read from the caller's status and Caddy's log. | 01 §14 as built  |
